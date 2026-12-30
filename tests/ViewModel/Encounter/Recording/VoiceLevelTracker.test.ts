import { AsrInputNormalizer } from '@/InferenceModel/Asr';
import { VoiceLevelTracker } from '@/ViewModel/Encounter/Recording/VoiceLevelTracker';
import { VoiceLevel } from '@/ViewModel/Encounter/Recording/Value/VoiceLevel';
import { VoiceLevelGeometry } from '@/ViewModel/Encounter/Recording/Value/VoiceLevelGeometry';

const STEP_MS = 33;

const feedFor = (tracker: VoiceLevelTracker, dbfs: number, fromMs: number, durationMs: number): number => {
    let last = fromMs;
    for (let time = fromMs; time <= fromMs + durationMs; time += STEP_MS) {
        tracker.accept(dbfs, time);
        last = time;
    }

    return last;
};

const establishIdeal = (tracker: VoiceLevelTracker): number => feedFor(tracker, -26, 0, 1023);

describe('VoiceLevelTracker thresholds', () => {
    it('derives the weak threshold from the ASR normalizer and the floor from its silence floor', () => {
        expect(VoiceLevelTracker.SILENCE_FLOOR_DBFS).toBe(AsrInputNormalizer.SILENCE_FLOOR_DBFS);
        expect(VoiceLevelTracker.WEAK_THRESHOLD_DBFS).toBe(
            AsrInputNormalizer.TARGET_RMS_DBFS - AsrInputNormalizer.MAX_GAIN_DB,
        );
        expect(VoiceLevelTracker.STRONG_THRESHOLD_DBFS).toBe(-8);
        expect(VoiceLevelTracker.SILENCE_FLOOR_DBFS).toBe(-50);
        expect(VoiceLevelTracker.WEAK_THRESHOLD_DBFS).toBe(-38);
    });

    it('classifies each band at its boundaries', () => {
        const levelOf = (dbfs: number): VoiceLevel => {
            const tracker = new VoiceLevelTracker();
            feedFor(tracker, dbfs, 0, 1023);

            return tracker.getLevel();
        };

        expect(levelOf(-50.1)).toBe(VoiceLevel.Silence);
        expect(levelOf(-50)).toBe(VoiceLevel.Weak);
        expect(levelOf(-49)).toBe(VoiceLevel.Weak);
        expect(levelOf(-38.1)).toBe(VoiceLevel.Weak);
        expect(levelOf(-38)).toBe(VoiceLevel.Ideal);
        expect(levelOf(-37.9)).toBe(VoiceLevel.Ideal);
        expect(levelOf(-8.1)).toBe(VoiceLevel.Ideal);
        expect(levelOf(-8)).toBe(VoiceLevel.Strong);
        expect(levelOf(-7.9)).toBe(VoiceLevel.Strong);
    });
});

describe('VoiceLevelTracker first reading and 2 s rule', () => {
    it('starts unavailable until the first measurement', () => {
        const tracker = new VoiceLevelTracker();

        expect(tracker.getLevel()).toBe(VoiceLevel.Unavailable);
        expect(tracker.getMotionRatio()).toBe(0);
    });

    it('listens on the first silent measurement', () => {
        const tracker = new VoiceLevelTracker();

        tracker.accept(-70, 0);

        expect(tracker.getLevel()).toBe(VoiceLevel.Silence);
    });

    it('keeps listening until one second of speech produced the first reading', () => {
        const tracker = new VoiceLevelTracker();
        feedFor(tracker, -26, 0, 990);

        expect(tracker.getLevel()).toBe(VoiceLevel.Silence);

        tracker.accept(-26, 1023);

        expect(tracker.getLevel()).toBe(VoiceLevel.Ideal);
    });

    it('waits two seconds of speech before a later reading change', () => {
        const tracker = new VoiceLevelTracker();
        establishIdeal(tracker);
        feedFor(tracker, -60, 20000, 2000);

        expect(tracker.getLevel()).toBe(VoiceLevel.Silence);

        feedFor(tracker, -6, 23000, 1980);
        expect(tracker.getLevel()).toBe(VoiceLevel.Silence);

        feedFor(tracker, -6, 23000 + 1980 + STEP_MS, STEP_MS * 2);
        expect(tracker.getLevel()).toBe(VoiceLevel.Strong);
    });

    it('does not count silence and does not reset the pending change', () => {
        const tracker = new VoiceLevelTracker();
        establishIdeal(tracker);
        feedFor(tracker, -60, 20000, 2000);
        feedFor(tracker, -6, 23000, 1980);
        expect(tracker.getLevel()).toBe(VoiceLevel.Silence);

        feedFor(tracker, -60, 25050, 2000);
        expect(tracker.getLevel()).toBe(VoiceLevel.Silence);

        feedFor(tracker, -6, 28000, STEP_MS * 2);

        expect(tracker.getLevel()).toBe(VoiceLevel.Strong);
    });

    it('does not switch when speech returns to the displayed level', () => {
        const tracker = new VoiceLevelTracker();
        establishIdeal(tracker);
        feedFor(tracker, -26, 1100, 4000);

        expect(tracker.getLevel()).toBe(VoiceLevel.Ideal);
    });
});

describe('VoiceLevelTracker hysteresis and median', () => {
    it('stays ideal just below the weak threshold and switches once the median is clearly weak', () => {
        const tracker = new VoiceLevelTracker();
        establishIdeal(tracker);
        feedFor(tracker, -39, 2000, 6000);

        expect(tracker.getLevel()).toBe(VoiceLevel.Ideal);

        feedFor(tracker, -42, 9000, 9000);

        expect(tracker.getLevel()).toBe(VoiceLevel.Weak);
    });

    it('stays ideal just above the strong threshold and switches once the median is clearly strong', () => {
        const tracker = new VoiceLevelTracker();
        establishIdeal(tracker);
        feedFor(tracker, -7, 2000, 6000);

        expect(tracker.getLevel()).toBe(VoiceLevel.Ideal);

        feedFor(tracker, -5, 9000, 10000);

        expect(tracker.getLevel()).toBe(VoiceLevel.Strong);
    });
});

describe('VoiceLevelTracker silences', () => {
    it('holds the last reading through silence', () => {
        const tracker = new VoiceLevelTracker();
        const lastSpeech = establishIdeal(tracker);
        feedFor(tracker, -60, lastSpeech + 100, 18500);

        expect(tracker.getLevel()).toBe(VoiceLevel.Ideal);
    });

    it('returns to listening after twenty seconds without speech', () => {
        const tracker = new VoiceLevelTracker();
        const lastSpeech = establishIdeal(tracker);
        feedFor(tracker, -60, lastSpeech + 100, 20100);

        expect(tracker.getLevel()).toBe(VoiceLevel.Silence);
    });
});

describe('VoiceLevelTracker pause and reset', () => {
    it('shows paused while paused and ignores levels until resume', () => {
        const tracker = new VoiceLevelTracker();
        feedFor(tracker, -26, 0, 1023);

        expect(tracker.setPaused(true)).toBe(VoiceLevel.Paused);
        expect(tracker.getMotionRatio()).toBe(0);
        tracker.accept(-26, 1100);
        expect(tracker.getLevel()).toBe(VoiceLevel.Paused);

        expect(tracker.setPaused(false)).toBe(VoiceLevel.Silence);
    });

    it('stays unavailable after a pause when nothing was ever measured', () => {
        const tracker = new VoiceLevelTracker();

        tracker.setPaused(true);

        expect(tracker.setPaused(false)).toBe(VoiceLevel.Unavailable);
    });

    it('resets to unavailable with no motion', () => {
        const tracker = new VoiceLevelTracker();
        establishIdeal(tracker);

        tracker.reset();

        expect(tracker.getLevel()).toBe(VoiceLevel.Unavailable);
        expect(tracker.getMotionRatio()).toBe(0);
    });
});

describe('VoiceLevelTracker motion', () => {
    it('rises toward the current level ratio and falls back on silence', () => {
        const tracker = new VoiceLevelTracker();
        const ratio = VoiceLevelGeometry.getRatio(-26);
        const end = feedFor(tracker, -26, 0, 1500);
        const sustained = tracker.getMotionRatio();
        expect(sustained).toBeCloseTo(ratio, 1);

        feedFor(tracker, -90, end + STEP_MS, 300);
        const falling = tracker.getMotionRatio();

        expect(falling).toBeLessThan(sustained);
        expect(falling).toBeGreaterThan(0);
    });
});
