import { Container } from '@/Core/Container';
import { SpeechTurn } from '@/Entity';
import { Localization } from '@/Localization';
import { ComparisonResult } from './Value/ComparisonResult';
import { MatchedNote } from './Value/MatchedNote';
import { SaidPassage } from './Value/SaidPassage';

/*
 * ==========================================================================
 * TODO(data) - THE COMPARISON IS A SAMPLE (DESIGN.md 2.9, frame F7)
 * --------------------------------------------------------------------------
 * Missing: the on-device comparison between the notes and the transcript
 * (EMBEDDINGS.md 8), its topics, and the medical-device opinion that must
 * come before any delivery.
 * What is real here: the lines of the notes, the quotes and their times.
 * What is invented: which line matches which quote, and the topics.
 * To plug: replace compare() by the engine, check in code that every quote
 * exists in the transcript at its time, keep the order of the encounter,
 * and publish its failure through ComparisonState.
 * ==========================================================================
 */

/** ComparisonSample - stands in for the comparison engine in development builds. */
export class ComparisonSample {
    public static readonly DURATION_MS = 2_000;
    private static readonly MIN_TEXT_LENGTH = 20;
    private static readonly NB_SAID_ONLY = 2;

    public constructor(private readonly localization: Localization) {}

    public compare(text: string, speechTurns: readonly SpeechTurn[]): ComparisonResult {
        const lines = text
            .split('\n')
            .map((line) => line.trim())
            .filter((line) => line !== '');
        const spokenTurns = speechTurns.filter(
            (turn) =>
                turn.speakerLabel !== SpeechTurn.THERAPIST_SPEAKER_LABEL &&
                turn.text.length >= ComparisonSample.MIN_TEXT_LENGTH,
        );
        const [matchedTurn, ...otherTurns] = spokenTurns;
        const [matchedLine, ...otherLines] = lines;
        const topic = this.localization.getLL().noteComparison.sampleTopic();

        return new ComparisonResult(
            otherTurns
                .slice(0, ComparisonSample.NB_SAID_ONLY)
                .map((turn) => new SaidPassage(topic, turn.text, turn.startTime)),
            matchedTurn === undefined ? lines : otherLines,
            matchedTurn === undefined || matchedLine === undefined
                ? []
                : [new MatchedNote(matchedLine, matchedTurn.text, matchedTurn.startTime)],
        );
    }
}

Container.register(ComparisonSample, () => new ComparisonSample(Container.get(Localization)));
