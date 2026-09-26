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
