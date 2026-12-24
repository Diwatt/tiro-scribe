use tiro_dsp::parakeet::tdt_word_aligner::TdtWordAligner;
use tiro_dsp::parakeet::AsrTimedText;
use tiro_dsp::TiroDspException;

fn pieces(values: &[&str]) -> Vec<String> {
    values.iter().map(|value| value.to_string()).collect()
}

#[test]
fn places_marker_opened_words_on_the_eighty_millisecond_grid() {
    let aligner = TdtWordAligner::new();

    let words = aligner
        .align(&pieces(&["▁Grosse", "▁dépression", "."]), &[3, 12, 14])
        .expect("valid tokens");

    assert_eq!(
        words,
        vec![
            AsrTimedText {
                text: "Grosse".to_string(),
                start_ms: 240,
                end_ms: 320,
            },
            AsrTimedText {
                text: "dépression.".to_string(),
                start_ms: 960,
                end_ms: 1200,
            },
        ]
    );
}

#[test]
fn opens_a_word_on_a_piece_without_marker_when_none_is_open() {
    let aligner = TdtWordAligner::new();

    let words = aligner
        .align(&pieces(&["Grosse", "dépression"]), &[0, 2])
        .expect("valid tokens");

    assert_eq!(
        words,
        vec![AsrTimedText {
            text: "Grossedépression".to_string(),
            start_ms: 0,
            end_ms: 240,
        }]
    );
}

#[test]
fn skips_a_bare_marker_piece() {
    let aligner = TdtWordAligner::new();

    let words = aligner.align(&pieces(&["▁", "▁Grosse"]), &[0, 2]).expect("valid tokens");

    assert_eq!(
        words,
        vec![AsrTimedText {
            text: "Grosse".to_string(),
            start_ms: 160,
            end_ms: 240,
        }]
    );
}

#[test]
fn clamps_a_word_end_to_the_next_word_start() {
    let aligner = TdtWordAligner::new();

    let words = aligner
        .align(&pieces(&["▁Grosse", "s", "▁dépression"]), &[2, 5, 5])
        .expect("valid tokens");

    assert_eq!(
        words,
        vec![
            AsrTimedText {
                text: "Grosses".to_string(),
                start_ms: 160,
                end_ms: 400,
            },
            AsrTimedText {
                text: "dépression".to_string(),
                start_ms: 400,
                end_ms: 480,
            },
        ]
    );
}

#[test]
fn keeps_the_own_end_when_the_next_word_starts_later() {
    let aligner = TdtWordAligner::new();

    let words = aligner.align(&pieces(&["▁Grosse", "▁dépression"]), &[0, 10]).expect("valid tokens");

    assert_eq!(words[0].end_ms, 80);
    assert_eq!(words[1].start_ms, 800);
}

#[test]
fn returns_no_word_for_an_empty_stream() {
    let aligner = TdtWordAligner::new();

    let words = aligner.align(&[], &[]).expect("empty stream is valid");

    assert!(words.is_empty());
}

#[test]
fn rejects_mismatched_token_and_frame_counts() {
    let aligner = TdtWordAligner::new();

    let error = aligner
        .align(&pieces(&["▁Grosse"]), &[0, 1])
        .err()
        .expect("mismatched counts are rejected");

    assert!(matches!(
        error,
        TiroDspException::InvalidInput { detail } if detail.contains("same length")
    ));
}

#[test]
fn rejects_a_negative_frame_index() {
    let aligner = TdtWordAligner::new();

    let error = aligner
        .align(&pieces(&["▁Grosse"]), &[-1])
        .err()
        .expect("negative frame is rejected");

    assert!(matches!(
        error,
        TiroDspException::InvalidInput { detail } if detail.contains("negative")
    ));
}

#[test]
fn rejects_a_frame_index_beyond_the_grid() {
    let aligner = TdtWordAligner::new();

    let error = aligner
        .align(&pieces(&["▁Grosse"]), &[TdtWordAligner::MAX_FRAME_INDEX + 1])
        .err()
        .expect("oversized frame is rejected");

    assert!(matches!(
        error,
        TiroDspException::InvalidInput { detail } if detail.contains("too large")
    ));
}

#[test]
fn rejects_decreasing_frame_indexes() {
    let aligner = TdtWordAligner::new();

    let error = aligner
        .align(&pieces(&["▁Grosse", "▁dépression"]), &[4, 3])
        .err()
        .expect("decreasing frames are rejected");

    assert!(matches!(
        error,
        TiroDspException::InvalidInput { detail } if detail.contains("decrease")
    ));
}
