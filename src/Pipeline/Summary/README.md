# Summary

The clinical summary of one encounter, built from the attributed transcript by
`EncounterSummaryStep`.

| Class | Role |
|---|---|
| `EncounterSummaryPlanner` | splits the transcript into blocks: prompt budget first (~2 400 tokens, measured), ten minutes as a hard cap |
| `EncounterSummaryPrompt` | the versioned wording of the two calls: free text, no structure for the model to respect (no JSON, no citation) |
| `EncounterSummaryStep` | the pipeline step: one map job per block, one merge job past the last block (a one-block encounter completes on its map job), cursor = block index |

The reply is free text and is trusted as it is: no parsing, no citation
resolution. A one-block encounter short-circuits the merge, and an empty merge
reply after its retry falls back to the block texts joined by a blank line.
Persisted values live in `src/Entity`: `EncounterSummary` (the row) and
`SummaryBlock`; `Value/` holds `SummaryBlockPlan`, the in-memory plan.

The bench behind these choices is `scripts/LlmBench/` (`free_text_bench.py`,
winner: Gemma 4 E2B, `temperature 0.3`).
