import type { ProsodyTrack } from '@/Pipeline';

/** The encounter's own curves (pitch and volume per minute, articulation per five minutes), shown with or without a habit. */
export class VoiceSessionCurves {
    public constructor(
        public readonly pitch: ProsodyTrack,
        public readonly articulation: ProsodyTrack,
        public readonly intensity: ProsodyTrack,
        public readonly durationMinutes: number,
        public readonly pitchMedianLabel: string,
        public readonly articulationMedianLabel: string,
    ) {}

    /** The middle of the minutes axis the curve card labels. */
    public getAxisMidMinutes(): number {
        return Math.round(this.durationMinutes / 2);
    }

    public isEmpty(): boolean {
        return this.pitch.values.length === 0 && this.articulation.values.length === 0 && this.intensity.values.length === 0;
    }
}
