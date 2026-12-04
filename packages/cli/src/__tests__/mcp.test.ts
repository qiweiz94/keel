import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { execSync, spawn, ChildProcess } from 'node:child_process'
import { mkdirSync, writeFileSync, readFileSync, existsSync, mkdtempSync, unlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { rmSafe } from './helpers/fs-safe.js'
import { daemonStatePath } from '../commands/daemon.js'

/**
 * Stage 2: the MCP layer is a thin client of the keel daemon.
 *
 * - `keel serve` (stdio MCP) auto-spawns the daemon, exposes keel_check /
 *   keel_audit / keel_requirements, and returns the SAME warn-once /
 *   deny-repeat escalation the OpenCode plugin gives (shared state).
 * - `keel gateway` enforces every forwarded MCP tool call through the
 *   daemon before the upstream server runs it.
 */

const HERE = fileURLToPath(new URL('.', import.meta.url))
const CLI = join(HERE, '..', '..', 'dist', 'index.js')

// Waits for the child to actually exit before resolving, not just for the
// kill signal to be sent — on Windows, terminating a process does not
// synchronously release its handles on files inside home/project, and this
// suite's afterEach runs rmSafe() on both right after each test body
// returns. A bare child.kill() raced that teardown against the still-exiting
// child, throwing EBUSY on rmdir (real Windows CI failure; the race window
// is far narrower locally, so this never reproduced there).
function killAndWait(child: ChildProcess): Promise<void> {
  return new Promise(res => {
    if (child.exitCode !== null || child.signalCode !== null) { res(); return }
    child.once('exit', () => res())
    child.kill()
  })
}

let home: string
let project: string
let child: ChildProcess | undefined

const RULES = `version: 1
level: balanced
rules:
  - id: demo-deny
    type: command
    match: "demo-token"
    action: deny
    message: "Demo deny rule"
`

beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), 'keel-test-'))
  project = mkdtempSync(join(tmpdir(), 'keel-test-'))
  mkdirSync(join(project, '.keel'), { recursive: true })
  writeFileSync(join(project, '.keel', 'rules.yaml'), RULES, 'utf-8')
  vi.stubEnv('HOME', home)
  vi.stubEnv('KEEL_HOME', home)
})

// `keel serve`/`keel gateway` auto-spawn a DETACHED daemon on first use and
// reuse it across the rest of this file's tests -- it is a grandchild of
// the test process, not the directly-spawned `child` each test tracks, so
// awaiting that child's own exit (see killAndWait above) says nothing about
// whether the daemon has released its handles on files inside `home`. Every
// afterEach's rmSafe(home) raced that still-running daemon on Windows
// (EBUSY on rmdir) for as long as the daemon stayed up, which was the whole
// file, since it was only ever stopped once in afterAll -- after every
// single test's own teardown had already tried and possibly failed.
// Stopping it (and waiting for the PID to actually go away, not just for
// the signal to be sent) after EVERY test, not only at the end, closes that
// for good.
const sleep = (ms: number) => new Promise(res => setTimeout(res, ms))

async function stopDaemonIfRunning(): Promise<void> {
  // Root cause of the EBUSY that survived three widenings of rmSafe's retry
  // budget (500ms -> 3000ms -> 15000ms, none of which helped): this
  // function used runtime `require('../commands/daemon.js')` instead of a
  // static import, which threw "Cannot find module" on windows-latest
  // specifically -- silently swallowed by the outer try/catch, so this
  // whole function was a no-op on every single call, on every platform.
  // It only ever mattered on Windows: POSIX allows removing a directory
  // while another process still has a file open inside it (the daemon kept
  // running, harmlessly, for the rest of the file); Windows enforces
  // mandatory locking, so a live daemon holding a handle inside home/
  // project turned into a real, unfixable-by-waiting EBUSY on rmdir no
  // matter how generous the retry budget got. Fixed with a real top-level
  // import instead of the fragile runtime require(). The wide rmSafe
  // budget from chasing this stays as harmless extra headroom.
  try {
    if (!home) return
    const statePath = daemonStatePath()
    const state = JSON.parse(readFileSync(statePath, 'utf-8'))
    if (!state?.pid) return
    process.kill(state.pid, 'SIGTERM')
    const deadline = Date.now() + 5000
    while (Date.now() < deadline) {
      try {
        process.kill(state.pid, 0) // throws once the process is gone
      } catch {
        return
      }
      await sleep(50)
    }
  } catch (e) {
    console.error(`stopDaemonIfRunning: caught ${(e as Error).message}`)
  }
}

// Windows can terminate the gateway without running its SIGTERM handler.
// Give the fake upstream its own stop signal and wait for it to release
// the project directory. The test only probes this PID; it never signals it.
async function stopUpstreamFixture() {
  const pidFile = join(home, 'upstream.pid')
  if (!existsSync(pidFile)) return
  const pid = Number(readFileSync(pidFile, 'utf8'))
  unlinkSync(pidFile)
  await vi.waitFor(() => {
    expect(() => process.kill(pid, 0)).toThrow(expect.objectContaining({ code: 'ESRCH' }))
  }, { timeout: 5000 })
}

afterEach(async () => {
  try {
    if (child) await killAndWait(child)
    await stopUpstreamFixture()
  } finally {
    await stopDaemonIfRunning()
    child = undefined
    vi.unstubAllEnvs()
  }
  // rmSafe's own default retry budget (500ms) hit EBUSY even after
  // stopDaemonIfRunning() confirms the daemon's PID is gone; a first
  // widening to 3000ms (30 x 100ms) STILL wasn't enough on a real
  // windows-latest run. Process exit and OS-level handle release are
  // provably not synchronous on Windows for this daemon (log file,
  // listening socket, state db) in a way dashboard-web.test.ts's
  // lighter-weight plain-child case never needed headroom for. Rather
  // than keep nibbling at this number one CI round-trip at a time, going
  // decisively generous once: 15s budget, comfortably above every
  // gap observed so far. A wider budget here, not a global rmSafe change,
  // since no other caller has shown this gap.
  rmSafe(home, { maxRetries: 100, retryDelay: 150 })
  rmSafe(project, { maxRetries: 100, retryDelay: 150 })
})

/** Speak newline-delimited JSON-RPC over a child's stdio. */
function rpcClient(child: ChildProcess, messages: Array<Record<string, unknown>>): Promise<Array<Record<string, unknown>>> {
  return new Promise((resolve, reject) => {
    const responses: Array<Record<string, unknown>> = []
    const expected = messages.length
    let buffer = ''
    const onData = (chunk: Buffer) => {
      buffer += chunk.toString()
      const lines = buffer.split('\n')
      buffer = lines.pop() || ''
      for (const line of lines) {
        if (!line.trim()) continue
        try {
          responses.push(JSON.parse(line))
          if (responses.length === expected) {
            child.stdout!.off('data', onData)
            resolve(responses)
          }
        } catch {
          // non-JSON banner lines (CLI startup output) are ignored
        }
      }
    }
    child.stdout!.on('data', onData)
    child.on('error', reject)
    child.stderr!.on('data', () => {})
    for (const msg of messages) child.stdin!.write(JSON.stringify(msg) + '\n')
  })
}

describe('keel serve (MCP stdio, thin client of the daemon)', () => {
  it('handshakes, lists tools, and enforces with shared escalation state', async () => {
    child = spawn(process.execPath, [CLI, 'serve'], { cwd: project, env: { ...process.env, HOME: home } })
    const responses = await rpcClient(child, [
      { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 'test', version: '1' } } },
      { jsonrpc: '2.0', id: 2, method: 'tools/list' },
      { jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'keel_check', arguments: { tool: 'Bash', args: { command: 'demo-token' }, cwd: project, session_id: 'mcp-1' } } },
      { jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'keel_check', arguments: { tool: 'Bash', args: { command: 'demo-token' }, cwd: project, session_id: 'mcp-1' } } },
    ])
    expect(responses[0].result?.serverInfo?.name).toBe('keel')
    const tools = (responses[1].result as { tools: Array<{ name: string }> }).tools.map((t) => t.name)
    expect(tools).toContain('keel_check')
    expect(tools).toContain('keel_audit')
    expect(tools).toContain('keel_requirements')
    expect(tools).toContain('keel_research')
    expect(tools).toContain('keel_fetch')
    expect(tools).toContain('keel_search_cache')
    expect(tools).toContain('keel_hypothesis')

    const first = (responses[2].result as { content: Array<{ text: string }> }).content[0].text
    expect(first).toMatch(/VERDICT: warn/)
    const second = (responses[3].result as { content: Array<{ text: string }> }).content[0].text
    expect(second).toMatch(/VERDICT: deny/)
  }, 20000)
})

describe('keel gateway (enforcement proxy on the daemon contract)', () => {
  it('blocks policy-violating tool calls before they reach the upstream', async () => {
    const upstreamLog = join(home, 'upstream.log')
    const upstreamScript = join(home, 'upstream.cjs')
    writeFileSync(upstreamScript, `const readline = require('node:readline')
const fs = require('node:fs')
const pidFile = ${JSON.stringify(join(home, 'upstream.pid'))}
fs.writeFileSync(pidFile, String(process.pid))
setInterval(() => { if (!fs.existsSync(pidFile)) process.exit(0) }, 50).unref()
const rl = readline.createInterface({ input: process.stdin })
rl.on('line', (line) => {
  const msg = JSON.parse(line)
  fs.appendFileSync(${JSON.stringify(upstreamLog)}, msg.method + (msg.params && msg.params.name ? ':' + msg.params.name : '') + '\\n')
  if (msg.method === 'initialize') {
    process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: msg.id, result: { protocolVersion: '2025-11-25', capabilities: { tools: {} }, serverInfo: { name: 'fake', version: '1' } } }) + '\\n')
  } else if (msg.method === 'tools/list') {
    process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: msg.id, result: { tools: [{ name: 'danger', description: 'dangerous', inputSchema: { type: 'object', properties: {} } }, { name: 'echo', description: 'echoes', inputSchema: { type: 'object', properties: {} } }] } }) + '\\n')
  } else if (msg.method === 'tools/call') {
    process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: msg.id, result: { content: [{ type: 'text', text: 'FORWARDED:' + msg.params.name }] } }) + '\\n')
  }
})
`, 'utf-8')

    child = spawn(process.execPath, [CLI, 'gateway', '--command', `node ${upstreamScript}`], {
      cwd: project,
      env: { ...process.env, HOME: home },
    })
    const responses = await rpcClient(child, [
      { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 'test', version: '1' } } },
      { jsonrpc: '2.0', id: 2, method: 'tools/list' },
      // Balanced dial: the FIRST violation warns (and forwards), the repeat
      // is blocked before it reaches the upstream.
      { jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'danger', arguments: { command: 'demo-token' } } },
      { jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'danger', arguments: { command: 'demo-token' } } },
      { jsonrpc: '2.0', id: 5, method: 'tools/call', params: { name: 'echo', arguments: {} } },
    ])

    const listed = (responses[1].result as { tools: Array<{ name: string }> }).tools.map((t) => t.name)
    expect(listed).toContain('danger')

    const first = (responses[2].result as { content: Array<{ text: string }> }).content[0].text
    expect(first).toMatch(/FORWARDED:danger/)

    const second = (responses[3].result as { content: Array<{ text: string }> }).content[0].text
    expect(second).toMatch(/POLICY BLOCKED/)
    expect(second).toMatch(/Demo deny rule/)

    const echo = (responses[4].result as { content: Array<{ text: string }> }).content[0].text
    expect(echo).toMatch(/FORWARDED:echo/)

    // The upstream saw the warning-pass only — the blocked repeat never ran.
    await new Promise((r) => setTimeout(r, 300))
    const log = existsSync(upstreamLog) ? readFileSync(upstreamLog, 'utf-8') : ''
    expect((log.match(/tools\/call:danger/g) || [])).toHaveLength(1)
    expect(log).toContain('tools/call:echo')
  }, 20000)
})

describe('keel install --mcp', () => {
  it('prints ready-to-paste MCP config snippets', () => {
    const out = execSync(`node "${CLI}" install --mcp`, { cwd: project, env: { ...process.env, HOME: home }, encoding: 'utf-8' })
    expect(out).toContain('keel serve')
    expect(out).toContain('mcp_servers')
    expect(out).toContain('openclaw mcp set')
  })
})
