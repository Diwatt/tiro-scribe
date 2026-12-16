import type { SpeechTurn } from '@/Entity/SpeechTurn';
import { VoiceLabel } from '../../../Diarize/Value/VoiceLabel';

/**
 * MergedTurn - one speaking turn after adjacent same-speaker ASR segments were
 * merged: the bounds cover the whole merged turn and isRetained marks whether
 * the attribution was reliable.
 */
export class MergedTurn {
    public constructor(
        public readonly speakerLabel: string,
        public readonly startTime: number,
        public readonly endTime: number,
        public readonly turns: readonly SpeechTurn[],
        public readonly isRetained: boolean,
    ) {}

    public getDurationMs(): number {
        return Math.max(0, this.endTime - this.startTime);
    }

    public isRetainedPatient(): boolean {
        return this.isRetained && this.speakerLabel === VoiceLabel.PATIENT;
    }

    public isRetainedTherapist(): boolean {
        return this.isRetained && this.speakerLabel === VoiceLabel.THERAPIST;
    }
}
