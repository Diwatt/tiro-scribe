# Summary

The clinical summary of one encounter, built from the attributed transcript by
`EncounterSummaryStep`.

| Class | Role |
|---|---|
| `EncounterSummaryPlanner` | splits the transcript into blocks: prompt budget first (~2 400 tokens, measured), ten minutes as a hard cap |
| `EncounterSummaryPrompt` | the versioned wording of the two calls; the reply is two flat string arrays, every fact ending with its `[n]` citation |
| `EncounterSummaryReplyParser` | turns one raw answer into a block: resolves `[n]` against the planned block, drops invented numbers (the transport — prose, fence, split answer — belongs to `LlmJsonReplyReader`) |
| `EncounterSummaryComposer` | assembles the encounter summary in code: facts concatenated and deduplicated, themes merged deterministically when the reduce call fails |
| `EncounterSummaryStep` | the pipeline step: one map job per block, one reduce job past the last block, cursor = block index |

`Value/SummaryBlockPlan` is the planned block (turns plus bounds). The persisted
values live in `src/Entity`: `EncounterSummary` (the row), `SummaryBlock` and
`SummaryFact` (one entry per block, one per fact).

The model never sees a turn id, a timestamp or an audio path: it names a turn
number inside its block, and the parser resolves it against the stored turns.
The bench behind these choices is `scripts/LlmBench/summary_bench.py`.
