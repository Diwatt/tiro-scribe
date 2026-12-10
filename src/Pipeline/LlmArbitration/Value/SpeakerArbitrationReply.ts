import { z } from 'zod';
import { LlmException } from '@/Exception';
import type { SpeakerArbitrationContext } from './SpeakerArbitrationContext';
import { SpeakerArbitrationDecision, SpeakerArbitrationReason } from './SpeakerArbitrationDecision';
import { SpeakerArbitrationSplitDecision } from './SpeakerArbitrationSplitDecision';

/**
 * SpeakerArbitrationReply - the strict answer of one LLM arbitration call: the
 * proposed relabels, the proposed splits, and nothing else. The prompt numbers
 * its turns, so the model echoes short indexes; the parser maps them back and
 * only accepts a split on a mixed-voices turn, strictly inside its words, with
 * two different speakers. Any violation is a rejection: status quo.
 */
export class SpeakerArbitrationReply {
    public static readonly SPEAKERS = ['therapist', 'patient'] as const;

    private static readonly SCHEMA = z
        .object({
            decisions: z.array(SpeakerArbitrationReply.decisionSchema()).optional(),
            splits: z.array(SpeakerArbitrationReply.splitSchema()).optional(),
        })
        .strict();

    public constructor(
        public readonly decisions: readonly SpeakerArbitrationDecision[],
        public readonly splits: readonly SpeakerArbitrationSplitDecision[],
    ) {}

    /** @throws {LlmException} when the answer left the reply contract. */
    public static parse(answer: string, context: SpeakerArbitrationContext): SpeakerArbitrationReply {
        const parsed = SpeakerArbitrationReply.parseJson(answer);
        if (!parsed.success) {
            throw new LlmException(`The arbitration answer is not the expected JSON: ${parsed.error.message}`);
        }

        return new SpeakerArbitrationReply(
            (parsed.data.decisions ?? []).map((decision) => SpeakerArbitrationReply.getDecisionOf(decision, context)),
            (parsed.data.splits ?? []).map((split) => SpeakerArbitrationReply.getSplitOf(split, context)),
        );
    }

    private static decisionSchema() {
        return z
            .object({
                turnId: z.number().int().positive(),
                speaker: z.string().min(1),
                reason: z.enum(SpeakerArbitrationReason).optional(),
            })
            .strict();
    }

    private static splitSchema() {
        return z
            .object({
                turnId: z.number().int().positive(),
                splitBeforeWord: z.number().int().min(0),
                firstSpeaker: z.string().min(1),
                secondSpeaker: z.string().min(1),
            })
            .strict();
    }

    private static getDecisionOf(
        decision: z.infer<ReturnType<typeof SpeakerArbitrationReply.decisionSchema>>,
        context: SpeakerArbitrationContext,
    ): SpeakerArbitrationDecision {
        const turnId = SpeakerArbitrationReply.getTurnIdOf(decision.turnId, context);
        if (!SpeakerArbitrationReply.isKnownSpeaker(decision.speaker)) {
            throw new LlmException(`The arbitration answer names an unknown speaker: ${decision.speaker}`);
        }

        return new SpeakerArbitrationDecision(
            turnId,
            decision.speaker,
            decision.reason ?? SpeakerArbitrationReason.AcousticUncertainty,
        );
    }

    private static getSplitOf(
        split: z.infer<ReturnType<typeof SpeakerArbitrationReply.splitSchema>>,
        context: SpeakerArbitrationContext,
    ): SpeakerArbitrationSplitDecision {
        const turnId = SpeakerArbitrationReply.getTurnIdOf(split.turnId, context);
        if (!SpeakerArbitrationReply.isKnownSpeaker(split.firstSpeaker) || !SpeakerArbitrationReply.isKnownSpeaker(split.secondSpeaker)) {
            throw new LlmException('The arbitration answer names an unknown split speaker');
        }
        if (split.firstSpeaker === split.secondSpeaker) {
            throw new LlmException(`The arbitration answer splits a turn into the same speaker: ${split.firstSpeaker}`);
        }
        if (!context.isMixedVoices(turnId)) {
            throw new LlmException(`The arbitration answer splits a turn that is not mixed: ${turnId}`);
        }
        const nbWords = context.getTimelineOf(turnId)?.getWords().length ?? 0;
        if (split.splitBeforeWord <= 0 || split.splitBeforeWord >= nbWords) {
            throw new LlmException(`The arbitration answer splits outside the turn words: ${split.splitBeforeWord}`);
        }

        return new SpeakerArbitrationSplitDecision(
            turnId,
            split.splitBeforeWord,
            split.firstSpeaker,
            split.secondSpeaker,
        );
    }

    private static isKnownSpeaker(speaker: string): boolean {
        return SpeakerArbitrationReply.SPEAKERS.includes(speaker as 'therapist' | 'patient');
    }

    private static parseJson(answer: string): ReturnType<typeof SpeakerArbitrationReply.SCHEMA.safeParse> {
        try {
            return SpeakerArbitrationReply.SCHEMA.safeParse(JSON.parse(SpeakerArbitrationReply.stripCodeBlock(answer)));
        } catch (error: unknown) {
            throw new LlmException(
                `The arbitration answer is not JSON: ${error instanceof Error ? error.message : String(error)}`,
            );
        }
    }

    private static getTurnIdOf(index: number, context: SpeakerArbitrationContext): string {
        const turnId = context.getTurnIdOf(index);
        if (turnId === undefined) {
            throw new LlmException(`The arbitration answer names a turn outside the request: ${index}`);
        }

        return turnId;
    }

    /** Drops the Markdown code block a model wraps its JSON in: the opening
     * line (```json, or a bare ```) and the closing marker. Text without a
     * block is returned untouched. */
    private static stripCodeBlock(answer: string): string {
        const trimmed = answer.trim();
        const opening = trimmed.startsWith('```') ? trimmed.indexOf('\n') : -1;
        if (opening === -1) {
            return trimmed;
        }
        const body = trimmed.slice(opening + 1);
        const closing = body.lastIndexOf('```');

        return (closing === -1 ? body : body.slice(0, closing)).trim();
    }
}
