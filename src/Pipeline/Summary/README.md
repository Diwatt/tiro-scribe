# Summary

The clinical summary of one encounter, built from the attributed transcript by
`EncounterSummaryStep`.

| Class | Role |
|---|---|
| `EncounterSummaryPlanner` | merges the consecutive turns of one speaker into prompt lines, then splits them into balanced blocks: prompt budget first (~3 400 tokens, measured), fifteen minutes as a hard cap |
| `SpeakerLineAssembler` | one pass over the transcript: the consecutive turns of one speaker become one `SpeakerTurnLine` (`P: ` or `T: ` printed once), cut between original turns when a run would outgrow one block; blank turns are left out |
| `EncounterSummaryPrompt` | the versioned wording of the calls: a prose single-pass prompt, a concise third-person prose map prompt for multi-block encounters, and a prose merge prompt (no JSON, no citation) |
| `EncounterSummaryStep` | the pipeline step: one map job per block, one merge job past the last block (a one-block encounter completes on its map job), cursor = block index |
| `EvenBlockSplitter` | one balanced split pass: the dynamic programme that places the cuts of a fixed block count as close as possible to the mean block cost, within the block budget |
| `PseudonymProposalWriter` | the subject-name proposals a completed summary leaves on its encounter: asked from the reserved LLM only while the subject is provisional, skipped for a known or patientless encounter |

The reply is free text and is trusted as it is: no parsing, no citation
resolution. A one-block encounter short-circuits the merge, and an empty merge
reply after its retry falls back to the block texts joined by a blank line.
`EncounterSummaryPrompt.VERSION` is stamped on every persisted block; a prompt
change bumps the step contract version so old summaries are run again.
Persisted values live in `src/Entity`: `EncounterSummary` (the row) and
`SummaryBlock`; `Value/` holds `SummaryBlockPlan`, the in-memory plan,
`SpeakerTurnLine`, one merged speaker line of the prompt, and
`SummaryBlockBudget`, what one block may carry (line cost, character budget,
duration cap).
