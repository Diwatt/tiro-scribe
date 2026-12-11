# Summary

The clinical summary of one encounter, built from the attributed transcript by
`EncounterSummaryStep`.

| Class | Role |
|---|---|
| `EncounterSummaryPlanner` | splits the transcript into blocks: prompt budget first (~2 400 tokens, measured), ten minutes as a hard cap |
| `EncounterSummaryPrompt` | the versioned wording of the two calls; the reply is two flat string arrays, every fact ending with its `[n]` citation |
| `SummaryReplyPayloadReader` | reads the model contract: two optional string arrays, merged from every top-level object the answer split into |
| `SummaryFactResolver` | resolves the `[n]` citation against the planned turns, drops an invented number, an out-of-range turn, a degenerate sentence, and counts the rejections |
| `EncounterSummaryReplyParser` | composes the two above into the block of a map call or the themes of a reduce call |
| `SummaryTextKey` | the comparison keys: one sentence, one theme — the only owner of the accent and word-length rules |
| `EncounterSummaryComposer` | assembles the encounter summary: facts concatenated and deduplicated, themes deduplicated once (its callers never rededuplicate) and capped |
| `EncounterSummaryStep` | the pipeline step: one map job per block, one reduce job past the last block, cursor = block index |

Persisted values live in `src/Entity`: `EncounterSummary` (the row),
`SummaryBlock` and `SummaryFact`. `Value/` holds the in-memory shapes:
`SummaryBlockPlan`, `SummaryReplyPayload`, `SummaryResolvedFacts` and
`SummaryParseResult`.

The model never sees a turn id, a timestamp or an audio path: it names a turn
number inside its block, and the resolver resolves it against the stored turns.
The bench behind these choices is `scripts/LlmBench/summary_bench.py`.
