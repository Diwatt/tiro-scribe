import { z } from 'zod';
import { LlmException } from '@/Exception';
import { SpeakerArbitrationDecision, SpeakerArbitrationReason } from './SpeakerArbitrationDecision';

/**
 * SpeakerArbitrationReply - the strict answer of one LLM arbitration call: the
 * proposed relabels and nothing else. The prompt numbers its turns, so the model
 * echoes a short index instead of a UUID; the parser maps it back to the real
 * turn id. A Markdown code block (```json ... ```) is stripped first - Qwen wraps
 * its JSON in one - then any free text, unknown field, index outside the request
 * or unknown speaker is a rejection: the caller keeps the status quo.
 */
export class SpeakerArbitrationReply {
    public static readonly SPEAKERS = ['therapist', 'patient'] as const;

    private static readonly SCHEMA = z
        .object({
            decisions: z.array(
                z
                    .object({
                        turnId: z.number().int().positive(),
                        speaker: z.string().min(1),
                        reason: z.enum(SpeakerArbitrationReason).optional(),
                    })
                    .strict(),
            ),
        })
        .strict();

    public constructor(public readonly decisions: readonly SpeakerArbitrationDecision[]) {}

    /** @throws {LlmException} when the answer left the reply contract.
     * `turnIdsByIndex` maps the prompt's 1-based turn index to the real id. */
    public static parse(
        answer: string,
        turnIdsByIndex: ReadonlyMap<number, string>,
    ): SpeakerArbitrationReply {
        const parsed = SpeakerArbitrationReply.parseJson(answer);
        if (!parsed.success) {
            throw new LlmException(`The arbitration answer is not the expected JSON: ${parsed.error.message}`);
        }
        const decisions = parsed.data.decisions.map((decision) => {
            if (!SpeakerArbitrationReply.SPEAKERS.includes(decision.speaker as 'therapist' | 'patient')) {
                throw new LlmException(`The arbitration answer names an unknown speaker: ${decision.speaker}`);
            }
            const turnId = turnIdsByIndex.get(decision.turnId);
            if (turnId === undefined) {
                throw new LlmException(`The arbitration answer names a turn outside the request: ${decision.turnId}`);
            }

            return new SpeakerArbitrationDecision(
                turnId,
                decision.speaker,
                decision.reason ?? SpeakerArbitrationReason.AcousticUncertainty,
            );
        });

        return new SpeakerArbitrationReply(decisions);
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
