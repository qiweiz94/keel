# Vizage Local v0.1 — Session Handoff

Original date: 2026-09-20
Last verified: 2026-09-26

Purpose: allow a new Codex session to continue the Vizage Local appliance and Harness work without reconstructing the previous discussion.

## Current state in one sentence

Vizage now has a committed and pushed local appliance plus agent Harness preview in the Vizage repository, but the release is not complete: backend integration, latest full regression, provider acceptance, Spark acceptance, and several hardening gates remain open.

## Product goal

Build a local browser application for a small business running on private hardware such as Spark 5/DGX-class hardware.

The first release targets one local owner account and three workflows:

1. Private document Q&A with source references.
2. Editable document summaries.
3. Identification of overdue follow-ups from imported data and drafting responses.

The system must use local inference only, imported files rather than live CRM/email connections, human review before export, and no automatic sending.

This release is not the broader general-purpose agent manager discussed earlier. The Harness is a local preview and supervision layer; broader agent operation remains deferred.

## Product vocabulary and boundaries

- Observed: an event was recorded.
- Allowed: Guard permitted the action.
- Verified: evidence supports the procedural claim.
- Approved: a human reviewed and approved it.
- Accepted: the owner explicitly accepted the output.

Do not collapse these states into a single “safe” or “correct” status.

Vizage Verify evaluates evidence freshness, claims, contradictions, citations, receipts, and output revisions. Vizage Guard controls policy-sensitive actions and must fail closed when authorization or durable recording is unavailable. Keel remains the source of the Guard artifact for this release; do not copy or delete the Keel repository.

## Repositories and ownership

### Vizage repository

Git root: `/Users/nanoclaw/Documents/GitHub/vizage`

Remote: `https://github.com/qiweiz94/vizage-main.git`

Current state verified 2026-09-20:

```text
master == origin/master
HEAD = 54c996d
working tree clean
```

Important directories:

- `appliance/` — local browser appliance, React/Vite frontend, Guard adapter, signed receipt support, acceptance fixtures and evidence.
- `harness/` — local agent supervision preview, provider adapters, task persistence, approvals, evidence, browser checks, and Harness acceptance record.

The release branch `codex/vizage-local-v01` was pushed and merged into `master`. It currently points to the earlier release commit `c4272df`; `master` additionally contains the final logging and acceptance-document commits. The authoritative branch is now `master`.

### Backend repository

Canonical checkout: `/Users/nanoclaw/code/finetune-platform`

The previously referenced managed worktree at `/Users/nanoclaw/.codex/worktrees/6afa/finetune-platform` no longer exists. Use the canonical checkout for inspection, but preserve its current dirty state.

Backend remote: `https://github.com/qiweiz94/finetune-platform.git`

The canonical checkout is on `feat/agent-design-from-lessons` at `77dfdbc` and contains many tracked modifications and untracked files from earlier platform work. It has not been committed, pushed, or merged in this handoff. Do not commit the entire worktree wholesale.

The backend owner remains responsible for the versioned `/api/appliance/v1` contract, authentication, documents, extraction/retrieval, model readiness, workflow jobs, outputs, review state, receipts, and durable records.

### Keel repository

Path: `/Users/nanoclaw/code/keel`

Keel is not being renamed or deleted during this release. Consume the pinned artifact under `vizage/appliance/vendor/`; preserve the external enforcement boundary.

## Vizage commits already completed

All are on the remote `master` branch:

```text
18ba8c2 feat: add local appliance and agent harness
c4272df test: scope review status assertion
d54f39f chore: quiet browser probe logging
54c996d docs: record harness acceptance boundary
```

The final acceptance document is:

`/Users/nanoclaw/Documents/GitHub/vizage/harness/ACCEPTANCE.md`

It explicitly records that the Harness is a preview and that provider and Local release gates remain open.

## What has been implemented

### Local appliance

- React/Vite local frontend.
- One-owner local foundation and API transport.
- Document import fixtures and provenance-aware citation validation.
- Q&A workflow with source references and output review/export surfaces.
- Summary workflow integration hooks and model identity checks.
- Lead import/mapping and follow-through workflow surfaces.
- TypeScript Guard adapter and signed envelope/receipt support.
- Acceptance runner, latency gate, recovery probes, restart checks, and synthetic fixtures.
- Pinned Keel artifact under `appliance/vendor/`.

### Harness

- Local HTTP service and browser UI.
- Claude and Codex provider-shaped adapters.
- Task persistence and restart recovery.
- Approval identity and stale/foreign approval rejection.
- Stop/Continue behavior.
- Imported-session isolation.
- Per-file diffs and evidence handling.
- Browser acceptance probe and local download evidence.

## Validation evidence and limits

The Harness acceptance record reports:

- Harness build passed.
- Harness Vitest: 6 files, 93 tests passed.
- Runtime integration: 16 tests passed.
- Synthetic browser probe passed for provider-shaped adapters.
- Real Codex reached native-shaped approval requests using the app-bundled CLI, but full live Stop/Continue acceptance remains open because the PATH CLI was incompatible with the configured model.
- Claude SDK is installed and tested with deterministic streams, but live Claude acceptance is pending authentication.

For the appliance:

- Earlier isolated parent Vizage verification passed 315 tests across 27 files before later evidence changes.
- TypeScript typecheck passed.
- Guard/Python synthetic interoperability and restart/idempotency probes passed.
- Terra reviewed the current source and focused evidence.
- The latest full Node regression was blocked by host `ENOSPC` before the disk cleanup. It must be rerun now that capacity has been restored.
- Synthetic browser or mocked download behavior is not proof of a real saved file. Latest-build saved-file proof remains open.

Latest regression checkpoint on 2026-09-26, after disk recovery:

- Appliance `npm run build`: passed.
- Appliance `npm test`: 27 files, 315 tests passed.
- Harness `npm run build`: passed.
- Harness `npm test`: 6 files, 93 tests passed.
- Disk: approximately 1.0 TiB available, 42% used.

This closes the prior host-capacity regression blocker, but it does not close the provider, backend, Spark, or saved-file acceptance gates.

Do not describe the release as fully accepted until the open gates below pass.

## Disk incident and resolution

The host previously reported a full data volume. The project directories were not the cause. Two temporary FOMC ingest test fixture databases consumed approximately 198 GiB:

```text
/private/var/folders/cs/fqn99pkd68l096f89j7fwb740000gn/T/ingest-exit-fomc-dry-OTW4GP/fixture.db
/private/var/folders/cs/fqn99pkd68l096f89j7fwb740000gn/T/ingest-exit-fomc-first-EXoyMk/fixture.db
```

The user explicitly approved deletion. Both directories were verified unopened and removed on 2026-09-19. A follow-up check on 2026-09-20 showed:

```text
1.8 TiB volume
557 GiB available
70% used
```

Do not delete additional temporary data without identifying the exact paths and confirming it is disposable.

## Open release gates

1. Agree and freeze the backend `/api/appliance/v1` contract and file ownership with the backend task.
2. Scope the backend changes into a dedicated branch/commit. Do not include unrelated inherited modifications from the detached worktree.
3. Rerun the complete latest appliance Node regression after disk recovery. **Completed 2026-09-26: 27 files and 315 tests passed.**
4. Rerun the complete latest Harness regression after disk recovery. **Completed 2026-09-26: 6 files and 93 tests passed.**
5. Finish immutable editable-summary revision handling and acceptance binding.
6. Produce latest-build real saved-file proof for Q&A/receipt exports.
7. Complete the Harness real Codex fixture journey with a compatible CLI.
8. Complete live Claude fixture acceptance after authentication is available.
9. Define and test Harness Guard binding across provider, project, session, run, approval request, revision, operation digest, expiry, and one-use semantics.
10. Run real-model, offline, cancellation, backup-restore, and Spark 5 acceptance.
11. Verify authenticated local HTTPS, private backend services, ARM64-compatible packaging, and external-egress restrictions.
12. Run the 30 labeled appliance acceptance scenarios: 10 Q&A, 10 summaries, and 10 follow-through cases.
13. Perform an independent review and final integrated regression before calling the release complete.

## Safety and non-goals

- Do not add cloud inference or live business-app connectors in this release.
- Do not add automatic email or CRM sending.
- Do not reimage Spark 5 or disrupt existing workloads.
- Do not silently substitute an unavailable model or provider.
- Do not claim semantic correctness merely because a test or citation check passed.
- Do not treat a local delivery receipt as proof that a file was saved unless filesystem evidence exists.
- Do not commit the dirty backend worktree wholesale.
- Do not modify or delete valuable data without a scoped, recoverable plan.

## Recommended next-session sequence

1. Read this document and `/Users/nanoclaw/Documents/GitHub/vizage/harness/ACCEPTANCE.md`.
2. Verify `git -C /Users/nanoclaw/Documents/GitHub/vizage status --short --branch` and confirm `master == origin/master`.
3. ~~Rerun the latest appliance tests now that disk capacity is healthy; record exact commands and full unfiltered output.~~ **Done 2026-09-26: build passed; 315/315 tests passed.**
4. ~~Rerun the latest Harness tests after disk recovery.~~ **Done 2026-09-26: build passed; 93/93 tests passed.**
5. Inspect the backend diff and establish an explicit allowlist of files for a separate backend branch.
6. Freeze the API contract before further frontend/backend divergence.
7. Repair the first release-blocking defect, run focused tests, obtain Terra review, integrate, and checkpoint.
8. Continue with the open gates in dependency order, keeping unknown and unavailable states visible.

## Copy-paste continuation prompt

```text
Continue Vizage Local v0.1 from:
/Users/nanoclaw/code/keel/session/VIZAGE-LOCAL-HANDOFF-2026-09-20.md

Authoritative Vizage repo:
/Users/nanoclaw/Documents/GitHub/vizage

master is pushed at 54c996d and clean. The local appliance and Harness preview are committed. The backend worktree at /Users/nanoclaw/.codex/worktrees/6afa/finetune-platform is detached at 77dfdbc and broadly dirty; do not commit it wholesale. First rerun the latest appliance regression now that the ENOSPC incident is resolved, then freeze the /api/appliance/v1 contract and create a scoped backend commit plan. Preserve all human-review, offline-only, Guard fail-closed, provenance, and release-gate boundaries. Do not claim completion while the open gates in the handoff remain unresolved.
```
