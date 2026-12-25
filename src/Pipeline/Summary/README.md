# Summary

The clinical summary of one encounter, built from the attributed transcript by
`EncounterSummaryStep`.

| Class | Role |
|---|---|
| `EncounterSummaryPlanner` | splits the transcript into blocks: prompt budget first (~3 400 tokens, measured), fifteen minutes as a hard cap |
| `EncounterSummaryPrompt` | the versioned wording of the calls: a prose single-pass prompt, a short factual bullet map prompt for multi-block encounters, and a prose merge prompt (no JSON, no citation) |
| `EncounterSummaryStep` | the pipeline step: one map job per block, one merge job past the last block (a one-block encounter completes on its map job), cursor = block index |

The reply is free text and is trusted as it is: no parsing, no citation
resolution. A one-block encounter short-circuits the merge, and an empty merge
reply after its retry falls back to the block texts joined by a blank line.
Persisted values live in `src/Entity`: `EncounterSummary` (the row) and
`SummaryBlock`; `Value/` holds `SummaryBlockPlan`, the in-memory plan.
