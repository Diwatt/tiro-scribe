import { Container } from '@/Core/Container';
import type { LlmArbitrationRequest } from './Value/LlmArbitrationRequest';
import type { LlmArbitrationTurn } from './Value/LlmArbitrationTurn';
import { LlmArbitrationMotive } from './Value/LlmArbitrationMotive';
import { TurnWordTimeline } from './Value/TurnWordTimeline';

/**
 * SpeakerArbitrationPrompt - the versioned prompt of one arbitration request:
 * the turns numbered from 1, each with its motive, label, evidence and text,
 * then the collation delta, then the strict JSON answer contract. A mixed-voices
 * turn lists its words indexed, which is the only thing a split may point at.
 */
export class SpeakerArbitrationPrompt {
    public static readonly VERSION = 2;

    /** The word a turn with no motive carries: the diarization trusts it. */
    private static readonly CONFIDENT_MOTIVE = 'confident';

    public render(request: LlmArbitrationRequest): string {
        return [
            'You review a diarized therapy session. Each line gives a turn number, the diarization motive, the current speaker, the evidence behind it and its text.',
            'Decide only the turns whose speaker is wrong. Never rewrite the text.',
            'A mixed-voices turn also lists its words as [0] [1] ... : to give the two voices their own turns, split it before a word index.',
            '',
            'Turns:',
            ...request.turns.map((turn, index) => SpeakerArbitrationPrompt.renderTurn(index + 1, turn)),
            ...SpeakerArbitrationPrompt.renderDelta(request.deltaText),
            '',
            'Answer with strict JSON only - no markdown, no prose:',
            '{"decisions":[{"turnId":1,"speaker":"therapist","reason":"dialogue_coherence"}],"splits":[{"turnId":2,"splitBeforeWord":3,"firstSpeaker":"therapist","secondSpeaker":"patient"}]}',
            'turnId is the number at the start of a line, speaker is "therapist" or "patient".',
            'A split names a mixed-voices turn only, a word index strictly inside it, and two different speakers.',
            'Add "reason":"dialogue_coherence" only when a literal correction in the dialogue proves the speaker; otherwise omit reason.',
            'Return {"decisions":[],"splits":[]} when nothing must change.',
        ].join('\n');
    }

    private static renderDelta(deltaText: string | null): string[] {
        if (deltaText === null) {
            return [];
        }

        return ['', 'Collation delta (reference against the native tracks):', deltaText];
    }

    /** The motive's own tag: a confident turn has none and reads as such. */
    private static renderMotive(turn: LlmArbitrationTurn): string {
        return turn.motive ?? SpeakerArbitrationPrompt.CONFIDENT_MOTIVE;
    }

    private static renderText(turn: LlmArbitrationTurn): string {
        if (turn.motive !== LlmArbitrationMotive.MixedVoices) {
            return `"${turn.turn.text}"`;
        }
        const words = new TurnWordTimeline(turn.turn).getWords();

        return words.map((word, index) => `[${index}]${word}`).join(' ');
    }

    private static renderTurn(index: number, turn: LlmArbitrationTurn): string {
        const confidence = turn.turn.speakerConfidence === null ? '-' : turn.turn.speakerConfidence.toFixed(2);
        const purity =
            turn.turn.speakerEvidence === null ? '-' : turn.turn.speakerEvidence.speakerPurity.toFixed(2);

        return `- ${index} | ${SpeakerArbitrationPrompt.renderMotive(turn)} | ${turn.turn.speakerLabel} | conf=${confidence} purity=${purity} | ${SpeakerArbitrationPrompt.renderText(turn)}`;
    }
}

Container.register(SpeakerArbitrationPrompt, () => new SpeakerArbitrationPrompt());
