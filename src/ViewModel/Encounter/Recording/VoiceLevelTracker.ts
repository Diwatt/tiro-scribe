import { AsrInputNormalizer } from '@/InferenceModel/Asr';
import { VoiceLevel } from '@/ViewModel/Encounter/Recording/Value/VoiceLevel';
import { VoiceLevelGeometry } from '@/ViewModel/Encounter/Recording/Value/VoiceLevelGeometry';
import { VoiceLevelMotion } from '@/ViewModel/Encounter/Recording/Value/VoiceLevelMotion';

/**
 * VoiceLevelTracker - the stable voice-level reading of one recording: the
 * median of the recent speech (5 s), a hysteresis around the thresholds, a
 * 2 s speech confirmation (1 s for the first reading), silences that hold the
 * last reading, the listening state after 20 s without speech, and the two
 * superimposed disc movements. Only levels leave this class, never samples.
 */
export class VoiceLevelTracker {
    public static readonly FIRST_READING_SPEECH_MS = 1000;
    public static readonly HYSTERESIS_DB = 2.5;
    public static readonly LISTENING_AFTER_SILENCE_MS = 20000;
    public static readonly READING_SPEECH_MS = 2000;
    public static readonly RECENT_WINDOW_MS = 5000;
    public static readonly SILENCE_FLOOR_DBFS = AsrInputNormalizer.SILENCE_FLOOR_DBFS;
    public static readonly STRONG_THRESHOLD_DBFS = -8;
    public static readonly WEAK_THRESHOLD_DBFS =
        AsrInputNormalizer.TARGET_RMS_DBFS - AsrInputNormalizer.MAX_GAIN_DB;

    private candidateLevel: VoiceLevel | null = null;
    private candidateSpeechMs = 0;
    private hasFirstReading = false;
    private hasMeasurement = false;
    private isPaused = false;
    private lastMotionAtMs: number | null = null;
    private lastSpeechAtMs: number | null = null;
    private level: VoiceLevel = VoiceLevel.Unavailable;
    private motionRatio = 0;
    private previousSpeechAtMs: number | null = null;
    private recentSpeech: Array<{ atMs: number; dbfs: number }> = [];
    private smoothedRatio = 0;

    public accept(dbfs: number, nowMs: number): VoiceLevel {
        if (this.isPaused) {
            return this.level;
        }
        if (!this.hasMeasurement) {
            this.hasMeasurement = true;
            this.level = VoiceLevel.Silence;
        }

        this.updateMotion(dbfs, nowMs);
        this.expireListening(nowMs);
        if (dbfs < VoiceLevelTracker.SILENCE_FLOOR_DBFS) {
            this.previousSpeechAtMs = null;

            return this.level;
        }

        this.acceptSpeech(dbfs, nowMs);

        return this.level;
    }

    public getLevel(): VoiceLevel {
        return this.level;
    }

    public getMotionRatio(): number {
        if (!this.hasMeasurement || this.isPaused) {
            return 0;
        }

        return this.motionRatio;
    }

    public setPaused(isPaused: boolean): VoiceLevel {
        this.isPaused = isPaused;
        this.lastMotionAtMs = null;
        this.motionRatio = 0;
        this.smoothedRatio = 0;
        this.clearSpeech();
        if (isPaused) {
            this.level = VoiceLevel.Paused;
        } else {
            this.level = this.hasMeasurement ? VoiceLevel.Silence : VoiceLevel.Unavailable;
        }

        return this.level;
    }

    public reset(): void {
        this.candidateLevel = null;
        this.candidateSpeechMs = 0;
        this.hasFirstReading = false;
        this.hasMeasurement = false;
        this.isPaused = false;
        this.lastMotionAtMs = null;
        this.level = VoiceLevel.Unavailable;
        this.motionRatio = 0;
        this.smoothedRatio = 0;
        this.clearSpeech();
    }

    private acceptSpeech(dbfs: number, nowMs: number): void {
        const deltaMs = this.previousSpeechAtMs === null ? 0 : Math.max(0, nowMs - this.previousSpeechAtMs);
        this.previousSpeechAtMs = nowMs;
        this.lastSpeechAtMs = nowMs;
        this.addSpeechSample(dbfs, nowMs);
        const median = this.getMedianSpeechDbfs();
        const candidate = this.getCandidateLevel(median);
        if (candidate === this.level) {
            this.candidateLevel = null;
            this.candidateSpeechMs = 0;

            return;
        }
        if (this.candidateLevel !== candidate) {
            this.candidateLevel = candidate;
            this.candidateSpeechMs = 0;
        }
        this.candidateSpeechMs += deltaMs;
        const requiredMs = this.hasFirstReading
            ? VoiceLevelTracker.READING_SPEECH_MS
            : VoiceLevelTracker.FIRST_READING_SPEECH_MS;
        if (this.candidateSpeechMs >= requiredMs) {
            this.level = candidate;
            this.hasFirstReading = true;
            this.candidateLevel = null;
            this.candidateSpeechMs = 0;
        }
    }

    private addSpeechSample(dbfs: number, nowMs: number): void {
        this.recentSpeech.push({ atMs: nowMs, dbfs });
        this.recentSpeech = this.recentSpeech.filter(
            (sample) => nowMs - sample.atMs <= VoiceLevelTracker.RECENT_WINDOW_MS,
        );
    }

    private clearSpeech(): void {
        this.candidateLevel = null;
        this.candidateSpeechMs = 0;
        this.lastSpeechAtMs = null;
        this.previousSpeechAtMs = null;
        this.recentSpeech = [];
    }

    private expireListening(nowMs: number): void {
        if (this.lastSpeechAtMs === null) {
            return;
        }
        if (nowMs - this.lastSpeechAtMs < VoiceLevelTracker.LISTENING_AFTER_SILENCE_MS) {
            return;
        }
        this.level = VoiceLevel.Silence;
        this.clearSpeech();
    }

    private getCandidateLevel(medianDbfs: number): VoiceLevel {
        if (this.level === VoiceLevel.Silence || this.level === VoiceLevel.Unavailable) {
            return VoiceLevelTracker.classifyRaw(medianDbfs);
        }
        const hysteresis = VoiceLevelTracker.HYSTERESIS_DB;
        const lower = VoiceLevelTracker.getLowerBound(this.level) - hysteresis;
        const upper = VoiceLevelTracker.getUpperBound(this.level) + hysteresis;
        if (medianDbfs >= lower && medianDbfs < upper) {
            return this.level;
        }

        return VoiceLevelTracker.classifyRaw(medianDbfs);
    }

    private getMedianSpeechDbfs(): number {
        if (this.recentSpeech.length === 0) {
            return VoiceLevelTracker.SILENCE_FLOOR_DBFS;
        }
        const values = this.recentSpeech.map((sample) => sample.dbfs).sort((left, right) => left - right);
        const middle = Math.floor(values.length / 2);
        if (values.length % 2 === 0) {
            return (values[middle - 1] + values[middle]) / 2;
        }

        return values[middle];
    }

    private updateMotion(dbfs: number, nowMs: number): void {
        const instantRatio = VoiceLevelGeometry.getRatio(dbfs);
        const deltaMs = this.lastMotionAtMs === null ? 0 : Math.max(0, nowMs - this.lastMotionAtMs);
        this.lastMotionAtMs = nowMs;
        const timeConstantMs =
            instantRatio >= this.smoothedRatio
                ? VoiceLevelMotion.PHRASE_ATTACK_MS
                : VoiceLevelMotion.PHRASE_RELEASE_MS;
        const alpha = deltaMs <= 0 ? 0 : 1 - Math.exp(-deltaMs / timeConstantMs);
        this.smoothedRatio += (instantRatio - this.smoothedRatio) * alpha;
        this.motionRatio = VoiceLevelMotion.getCombinedRatio(this.smoothedRatio, instantRatio);
    }

    private static classifyRaw(dbfs: number): VoiceLevel {
        if (dbfs >= VoiceLevelTracker.STRONG_THRESHOLD_DBFS) {
            return VoiceLevel.Strong;
        }
        if (dbfs >= VoiceLevelTracker.WEAK_THRESHOLD_DBFS) {
            return VoiceLevel.Ideal;
        }

        return VoiceLevel.Weak;
    }

    private static getLowerBound(level: VoiceLevel): number {
        if (level === VoiceLevel.Ideal) {
            return VoiceLevelTracker.WEAK_THRESHOLD_DBFS;
        }
        if (level === VoiceLevel.Strong) {
            return VoiceLevelTracker.STRONG_THRESHOLD_DBFS;
        }

        return Number.NEGATIVE_INFINITY;
    }

    private static getUpperBound(level: VoiceLevel): number {
        if (level === VoiceLevel.Weak) {
            return VoiceLevelTracker.WEAK_THRESHOLD_DBFS;
        }
        if (level === VoiceLevel.Ideal) {
            return VoiceLevelTracker.STRONG_THRESHOLD_DBFS;
        }

        return Number.POSITIVE_INFINITY;
    }
}
