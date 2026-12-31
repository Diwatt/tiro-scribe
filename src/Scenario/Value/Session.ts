import type { Dayjs } from 'dayjs';

/** One session of the scenario pack: the bounded WAV file and the day it stands for. */
export class Session {
    public constructor(
        public readonly id: string,
        public readonly file: string,
        public readonly recordedAt: Dayjs,
        public readonly durationSec: number,
    ) {}
}
