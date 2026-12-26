# Parakeet

TDT post-processing for the Parakeet-ultra engine: turns the decoded token stream
into dated words on the 80 ms encoder grid, then groups them into turns the app
maps to `SpeechSegment`. The mel input lives in `../mel/`
(`AsrMelInputExtractor`).

## Call order

1. `TdtWordAligner.align` – one segment: the SentencePiece pieces and their frame
   indexes become dated words; a `▁` piece opens a word, a word ends at its own
   last frame, bounded by the next word start. Every bound is monotonic.
2. `AsrTurnSplitter.split` – the same segment's words: a 500 ms pause or a word
   ending in `. ? !` opens a turn, any other word extends the current turn's
   text and end bound.

## Actors

| File | Role |
|---|---|
| `tdt_word_aligner.rs` | Places the decoded pieces on the 80 ms grid and validates the frame indexes. |
| `asr_turn_splitter.rs` | Groups the words into turns on pause or sentence punctuation. |

## Values

| Group | Classes |
|---|---|
| Timings | `asr_timed_text.rs` (`AsrTimedText`: one word or one turn) |
| Result | `asr_turn_result.rs` (`AsrTurnResult`: `words` and `turns`) |

## Not here

The greedy TDT decode loop (encoder, decoder step, joint) runs on the ExecuTorch
side in TypeScript; the tokenizer that maps token ids to pieces also stays there.
