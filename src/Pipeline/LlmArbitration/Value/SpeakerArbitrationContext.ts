import type { TurnWordTimeline } from './TurnWordTimeline';

/**
 * SpeakerArbitrationContext - what the reply contract needs to know about one
 * request: the index the prompt printed for each turn, the words of every
 * splittable turn, and which turns carry the mixed-voices motive (the only ones
 * the LLM may cut).
 */
export class SpeakerArbitrationContext {
    public constructor(
        public readonly turnIdsByIndex: ReadonlyMap<number, string>,
        public readonly timelinesByTurnId: ReadonlyMap<string, TurnWordTimeline>,
        public readonly mixedVoicesTurnIds: ReadonlySet<string>,
    ) {}

    public getTimelineOf(turnId: string): TurnWordTimeline | undefined {
        return this.timelinesByTurnId.get(turnId);
    }

    public getTurnIdOf(index: number): string | undefined {
        return this.turnIdsByIndex.get(index);
    }

    public isMixedVoices(turnId: string): boolean {
        return this.mixedVoicesTurnIds.has(turnId);
    }
}
