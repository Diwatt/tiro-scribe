# Audio lifecycle model

`AudioLifecycle.qnt` models the encrypted recording lifecycle (R1–R4, temporal R3).
`AudioLifecycleTraces.qnt` holds deterministic scenarios exported as ITF traces and
replayed against the real orchestration classes.

## Solo workflow

- Editing the model or a trace scenario: `pnpm run quint:typecheck`.
- Regenerating trace fixtures: `pnpm run quint:traces` (updates
  `tests/Pipeline/Orchestration/__fixtures__/quint-traces/*.trace.json`).
- Checking graph parity and replaying the traces: `pnpm run quint:replay` (also
  covered by `pnpm test`).
- Full TLC verification: `pnpm run quint:verify` (a few seconds locally; CI keeps
  it on `workflow_dispatch`).
- PRs touching the model or pipeline get the fast parity + replay job; TLC stays manual.
