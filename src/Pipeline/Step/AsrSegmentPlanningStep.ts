import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import { AsrSegment } from '@/Entity/AsrSegment';
import { CursorUnit } from '@/Entity/Value/CursorUnit';
import type { Encounter } from '@/Entity/Encounter';
import type { SpokenPhrase } from '@/Entity/SpokenPhrase';
import { StepKey } from '@/Entity/Value/StepKey';
import { AsrEngineProfile, AsrEngineSetting } from '@/InferenceModel/Asr';
import { Statistics } from '@/Math';
import { AsrSegmentRepository } from '@/Repository/AsrSegmentRepository';
import { SpokenPhraseRepository } from '@/Repository/SpokenPhraseRepository';
import type { ReservedModelCollection } from '../ModelLoading/Value/ReservedModelCollection';
import type { ComputeTarget } from '../Throttle/Value/ComputeTarget';
import { StepDemand } from '../Throttle/Value/StepDemand';
import { SegmentPlanTuningEvent } from '../TuningLog/Value/SegmentPlanTuningEvent';
import { AsrStep } from './AsrStep';
import type { Step } from './Step';
import { PackedAsrWindow } from './Value/PackedAsrWindow';

/**
 * AsrSegmentPlanningStep - the asr segment planner over the vad phrase map: one job
 * emits EVERY AsrSegment whose bounds are fixed past the cursor, without ever
 * rewriting an emitted segment (the live lot (e) prerequisite) - the planner
 * only re-arranges persisted rows, its compute is negligible. Consecutive runs
 * pack into ONE contiguous window [first start, last end] (the silence between
 * them stays inside the window, so no timestamp ever drifts): the whisper
 * encoder pays a near-fixed cost per call, so filling the 30 s window divides
 * the calls by ~2. The cursor counts phrases consumed, the segment index
 * counts emitted segments - the two diverge as soon as packing merges.
 */
export class AsrSegmentPlanningStep implements Step {
    /** Widest mergeable silence between two runs: past it, a fresh window
     * starts instead of feeding the encoder a long tail of silence. */
    public static readonly MAX_MERGEABLE_GAP_MS = 3_000;
    /** Widest packed window for the default Whisper engine: a 1 s safety margin
     * under its 30 s encoder window. The active engine profile owns the live
     * value; a single run longer than the cap is emitted as is. */
    public static readonly MAX_PACKED_ASR_WINDOW_MS = AsrEngineProfile.WHISPER.maxWindowMs;
    /** The Whisper default of the planning rules: this step runs no inference,
     * it re-arranges the vad step's phrase map into asr segments. */
    public static readonly MODEL_VERSION = AsrEngineProfile.WHISPER.segmentPlanVersion;

    public readonly key = StepKey.AsrSegmentPlanning;
    public readonly dependsOn: readonly StepKey[] = [StepKey.Vad];
    public readonly cursorUnit = CursorUnit.SegmentIndex;
    public readonly isCoveredByExistingTranscription = true;
    public readonly isAudioRequired = false;
    public readonly supersededVersions: readonly string[] = [];
    public readonly requirements: StepDemand = new StepDemand({
        capabilities: [],
        estimatedRamBytes: 0,
        canUseAccelerator: false,
    });

    public constructor(
        private readonly spokenPhraseRepository: SpokenPhraseRepository,
        private readonly asrSegmentRepository: AsrSegmentRepository,
        private readonly logger: AppLogger,
        private readonly asrEngineSetting: AsrEngineSetting,
    ) {}

    /** The planning rules follow the active engine: its packing cap changes the
     * emitted windows, so the model-version key changes with it. */
    public get modelVersion(): string {
        return this.getProfile().segmentPlanVersion;
    }

    public isEnabledFor(): boolean {
        return true;
    }

    public async hasPersistedOutput(encounterId: string): Promise<boolean> {
        return this.asrSegmentRepository.existsAtIndex(encounterId, 0);
    }

    public async getPersistedCursor(_encounter: Encounter): Promise<number> {
        return 0;
    }

    public async isJobReady(encounterId: string, cursor: number): Promise<boolean> {
        const nbPhrases = await this.spokenPhraseRepository.count({ encounterId });

        return nbPhrases > cursor;
    }

    public async runJob(
        encounterId: string,
        cursor: number,
        _target: ComputeTarget,
        _models: ReservedModelCollection,
        signal: AbortSignal,
    ): Promise<number> {
        if (signal.aborted) {
            return cursor; // aborted before anything was emitted
        }
        const phrases = await this.spokenPhraseRepository.findByEncounter(encounterId);
        if (phrases.length <= cursor) {
            return cursor; // no fixed bounds beyond the cursor: the job is done
        }

        // one job: every segment whose bounds are fixed past the cursor,
        // packed over the runs already persisted; the next segment index is
        // the count the encounter already carries, never the phrase cursor
        const nbExistingSegments = await this.asrSegmentRepository.countForEncounter(encounterId);
        const segments = this.getPackedAsrWindows(phrases.slice(cursor)).map((window, offset) =>
            AsrSegment.create(encounterId, nbExistingSegments + offset, window.startMs, window.endMs),
        );
        await this.asrSegmentRepository.persistMany(segments); // the worker checkpoints the cursor after the job

        this.logger.debug('[AsrSegmentPlanningStep] segments emitted', {
            encounterUuid: encounterId,
            fromSegmentIndex: nbExistingSegments,
            nbSegments: segments.length,
            nbPhrases: phrases.length - cursor,
        });
        this.logSegmentPlan(encounterId, phrases.length - cursor, nbExistingSegments, segments);

        return phrases.length;
    }

    /** Segments are never rewritten, only deleted: an invalidation replay
     * re-emits the whole list from the (new) phrase map. */
    public async clearOutput(encounterId: string): Promise<void> {
        await this.asrSegmentRepository.deleteByEncounter(encounterId);
    }

    private logSegmentPlan(
        encounterUuid: string,
        nbPhrases: number,
        nbExistingSegments: number,
        segments: readonly AsrSegment[],
    ): void {
        if (segments.length === 0) {
            return;
        }
        const durationsMs = segments.map((segment) => segment.getEndMs() - segment.getStartMs());
        const nbShortInterior = durationsMs.filter((durationMs, offset) => {
            const segmentIndex = nbExistingSegments + offset;

            return (
                segmentIndex > 0 &&
                segmentIndex < nbExistingSegments + segments.length - 1 &&
                durationMs < AsrStep.SHORT_INTERIOR_THRESHOLD_MS
            );
        }).length;
        this.logger
            .getChannel(AppLogger.TUNING_CHANNEL)
            .logEvent(
                new SegmentPlanTuningEvent(
                    encounterUuid,
                    nbPhrases,
                    segments.length,
                    Math.min(...durationsMs),
                    Statistics.getMedian(durationsMs),
                    Math.max(...durationsMs),
                    nbShortInterior,
                ),
            );
    }

    /** Packs consecutive runs into contiguous [first start, last end] windows:
     * a run joins only under MAX_MERGEABLE_GAP_MS and the active max window;
     * a persisted run longer than the phrase cap is split under that window. */
    private getPackedAsrWindows(phrases: readonly SpokenPhrase[]): PackedAsrWindow[] {
        const profile = this.getProfile();
        const windows: PackedAsrWindow[] = [];
        for (const phrase of phrases) {
            for (const candidate of this.getCandidateWindows(phrase, profile)) {
                const openWindow = windows[windows.length - 1];
                const isMergeable =
                    openWindow != null &&
                    candidate.startMs - openWindow.endMs <= AsrSegmentPlanningStep.MAX_MERGEABLE_GAP_MS &&
                    candidate.endMs - openWindow.startMs <= profile.maxWindowMs;
                if (isMergeable) {
                    windows[windows.length - 1] = openWindow.withEndMs(candidate.endMs);
                } else {
                    windows.push(candidate);
                }
            }
        }

        return windows;
    }

    /** Equal contiguous parts under the packing cap when the run outgrew the active phrase cap. */
    private getCandidateWindows(phrase: SpokenPhrase, profile: AsrEngineProfile): readonly PackedAsrWindow[] {
        const startMs = phrase.getStartMs();
        const endMs = phrase.getEndMs();
        const durationMs = endMs - startMs;
        if (durationMs <= profile.maxRunMs) {
            return [new PackedAsrWindow(startMs, endMs)];
        }
        const nbParts = Math.ceil(durationMs / profile.maxWindowMs);
        const candidates: PackedAsrWindow[] = [];
        for (let partIndex = 0; partIndex < nbParts; partIndex += 1) {
            const partStartMs = startMs + Math.floor((durationMs * partIndex) / nbParts);
            const partEndMs =
                partIndex === nbParts - 1 ? endMs : startMs + Math.floor((durationMs * (partIndex + 1)) / nbParts);
            if (partEndMs > partStartMs) {
                candidates.push(new PackedAsrWindow(partStartMs, partEndMs));
            }
        }

        return candidates;
    }

    private getProfile(): AsrEngineProfile {
        return AsrEngineProfile.getProfile(this.asrEngineSetting.getKind());
    }
}

Container.register(
    AsrSegmentPlanningStep,
    () =>
        new AsrSegmentPlanningStep(
            Container.get(SpokenPhraseRepository),
            Container.get(AsrSegmentRepository),
            Container.get(AppLogger),
            Container.get(AsrEngineSetting),
        ),
);
