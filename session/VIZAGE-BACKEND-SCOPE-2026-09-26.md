# Vizage Local backend integration scope

Verified: 2026-09-26

## Current backend checkout

Canonical checkout:

`/Users/nanoclaw/code/finetune-platform`

Branch and baseline:

```text
branch: feat/agent-design-from-lessons
HEAD:   77dfdbc
```

The checkout is broadly dirty with unrelated tracked modifications and many
untracked platform files. It must not be committed wholesale.

The previously referenced managed worktree at
`/Users/nanoclaw/.codex/worktrees/6afa/finetune-platform` no longer exists.

## What is already verified

The backend contains a detailed draft contract at:

`docs/appliance-v1-contract.md`

The contract explicitly distinguishes implemented Phase 1 routes, guarded
Phase 2 routes, and proposed routes. It defines server-owned authentication,
capabilities, local model identity, document provenance, workflow jobs,
output revisions, review, downloads, and execution receipts.

The frontend packages are green after disk recovery:

- `vizage/appliance`: build passed; 27 files and 315 tests passed.
- `vizage/harness`: build passed; 6 files and 93 tests passed.

## Contract conformance findings

The v1 contract is not ready to freeze yet. These mismatches were verified
against the current backend source and tests on 2026-09-26.

### Destructive document deletion bypasses Guard

`ftp/serve/console/appliance_v1.py` currently advertises `document_delete`
enabled whenever the route is installed, and `delete_document` calls
`execute_source_deletion` directly. That handler does not call
`appliance_v1_guard_authorizer`, persist a pre-execution Guard intent, or
write a durable `document_delete` receipt. The request's `dry_run` flag does
not provide a Guard authorization for the destructive path. Current tests
explicitly expect the capability to be enabled and invoke the endpoint
without a Guard decision.

This violates the release rule that authorization and required durable
recording precede guarded execution. The backend owner was notified. Required
proof includes: capability stays unavailable without verified Guard; denial
does not mutate; failure to record intent does not mutate; successful delete
has a durable receipt bound to the operation; and dry-run behavior is
explicitly tested.

The supporting implementation needs more than a route-level check:

- `GuardAuthorizationRequest.action` currently permits only `workflow_run` and
  `output_review`.
- The loopback Guard request adapter currently adds workflow metadata only for
  `workflow_run`; its request schema and the Keel policy contract need an
  explicit `document_delete` operation mapping.
- `workflow_execution_intents` requires a workflow ID and is unique per
  workflow. Output review has its own immutable intent table. Document delete
  needs a durable pre-action intent path with immutable identity and
  operation digest; decide whether that is a dedicated table or a carefully
  generalized operation-intent table.
- `execution_receipts` accepts the `document_delete` action, but its public
  shape still requires `workflow_id`. The delete API returns `deletion_id`.
  Define the binding and retrieval semantics rather than overloading the field
  implicitly.
- `source_deletion_audit` records deletion work, but it does not contain the
  verified Guard envelope and is not a substitute for a Guard-bound intent
  and terminal receipt.

### Contract route truth summary contradicts its endpoint inventory

The opening section of `docs/appliance-v1-contract.md` says all routes outside
the session/model, selected workflow/review, and export set are proposed.
Later sections mark libraries, document inventory, preview, import, and delete
as implemented. Those cannot both be the authoritative route status. Update
the truth summary to match the route inventory and tested state before
freezing the contract.

### Common error envelope is not implemented

The contract specifies errors containing `detail`, stable `code`,
`request_id`, and optional `issues`. The console's JSON
`HTTPException` handler currently returns only `{detail}`; v1 tests assert
that shape. Validation errors also need an explicit v1 policy. Either
implement the documented structured envelope for v1 and update the client and
tests, or revise the contract and clients together to use the actual stable
error contract. Preserve existing non-v1 console compatibility.

### Q&A is the only executable workflow

The frontend's closed workflow type includes summary and follow-up intents,
but the backend accepts those request shapes only for validation and returns
`503` because only `document_qa` has an execution worker. The current contract
does say Phase 2 is Q&A-only, so this is not a wire mismatch if those
capabilities remain disabled; it is still an open product acceptance gate.

## Contract decision needed before integration

The backend owner has been asked to return a coordinated checkpoint covering
the deletion Guard/receipt path, the route truth summary, and the v1 error
shape. Keep the frontend clients strict and do not silently weaken their
validators to mask backend differences. Align the Python contract, route
behavior, and TypeScript validators/tests in one reviewed integration step.

## Appliance candidate file groups

These groups appear to belong to the Vizage Local backend integration, but
must still be reviewed for dependency completeness before commit.

### API and console composition

- `ftp/serve/console/appliance_v1.py`
- `ftp/serve/console/appliance_v1_documents.py`
- `ftp/serve/console/appliance_v1_workflows.py`
- `ftp/serve/console/guard_authorizer.py`
- `ftp/serve/console/document_import.py`
- `ftp/serve/console/execution_receipts.py`
- `ftp/serve/console/model_selection.py`
- `ftp/serve/console/assistant.py`
- `ftp/serve/console/document_delete.py`
- `ftp/serve/console/document_import.py`
- `ftp/serve/console/static/vizage/`

### Assistant, retrieval, and local model support

- `ftp/assistants/`
- `ftp/documents/`
- `ftp/eval/assistant.py`
- `ftp/eval/extraction.py`
- `ftp/gates/local_model.py`
- `ftp/models/model_bundles.py`
- `ftp/retrieval/`
- `ftp/ops/document_delete.py`
- `ftp/ops/document_roots.py`
- `ftp/ops/offline_runtime.py`
- `ftp/ops/release_receipt.py`
- related acceptance/recovery evidence helpers only when referenced by the
  scoped tests or runtime entry points

### Durable storage

The document/workflow implementation references migrations `009` through
`022`, including document sources, libraries, indexing repair, execution
receipts, appliance workflows, execution intents, text source types, model
provenance, GPU lease, and immutable output-review intents.

Do not assume all migrations belong in one release commit. Verify the schema
dependency chain and whether earlier migrations are already present in the
target deployment line.

### Tests and contract evidence

Candidate focused tests include:

- `tests/test_appliance_v1_*.py`
- `tests/test_appliance_workflow_store.py`
- `tests/test_guard_authorizer.py`
- `tests/test_execution_receipts.py`
- `tests/test_citation_validation.py`
- `tests/test_document_*.py`
- `tests/test_grounded_*.py`
- `tests/test_owned_qa_worker.py`
- `tests/test_local_model_gate.py`
- `tests/test_model_*.py`
- `tests/test_workflow_gpu_integration.py`

These names are a starting inventory, not an approval to stage every file.

## Critical mixed-file warning

`ftp/serve/console/app.py` has approximately 351 additions and 35 deletions.
It contains appliance wiring, but also unrelated model, auth, operational,
and platform changes. It must be split by hunk or reconstructed from the
baseline with only these appliance responsibilities:

- server-owned appliance model selection and identity checks;
- document-root and extraction composition;
- Vizage static mount and safe login return target;
- appliance v1 route installation;
- explicit Guard authorizer injection and fail-closed workflow enablement;
- server-owned tenant/bootstrap state required by the appliance contract.

The backend branch should not include unrelated changes merely because they
are adjacent in `app.py`.

## Recommended next implementation sequence

1. Create a fresh backend worktree from `77dfdbc` or the approved backend base
   branch. Do not work directly on the broad dirty checkout.
2. Build a dependency manifest from the candidate imports and migrations.
3. Reconstruct `app.py` appliance hunks only; do not stage the whole file.
4. Copy/port only the allowlisted candidate files into the fresh worktree.
5. Run focused backend tests for session/capabilities, documents, workflows,
   receipts, Guard authorization, model identity, and restart/idempotency.
6. Run the broader backend suite only after the focused scope is green.
7. Have the backend owner review the contract and ownership boundary.
8. Commit the backend as a separate branch/PR; integrate with Vizage only
   after the API contract and revision/receipt semantics agree.

## Do not do yet

- Do not commit the canonical dirty checkout wholesale.
- Do not delete or reset unrelated backend changes.
- Do not treat the draft contract as proof that every route is live.
- Do not enable a workflow without a verified Guard authorizer and durable
  intent/receipt binding.
- Do not claim the appliance release is complete until latest-build saved-file,
  backend, Spark, provider, and 30-scenario gates pass.
