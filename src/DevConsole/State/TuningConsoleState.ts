import { observable } from '@legendapp/state';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import { ErrorMessage } from '@/Exception';
import { BootTuningReporter } from '@/Pipeline';
import { StepJobThrottler } from '@/Pipeline/Throttle/StepJobThrottler';
import { AdaptiveDutyCycleCalibrationRepository } from '@/Repository/AdaptiveDutyCycleCalibrationRepository';
import { BenchmarkException } from '../Exception/BenchmarkException';

/**
 * TuningConsoleState - the DevConsole tuning section's state: shows the
 * learned adaptive profile and the tuning journal size, exports the journal
 * (profile snapshot header + every retained line) through the system share
 * sheet, and resets both so a bench campaign starts clean.
 */
export class TuningConsoleState {
    public readonly chargingSummary = observable('pause ratio —');
    public readonly batterySummary = observable('pause ratio —');
    public readonly baselineSummary = observable('baseline long RTF —');
    public readonly logSizeSummary = observable('logs 0 B');
    public readonly isLoading = observable(false);
    public readonly error = observable<string | null>(null);

    public constructor(
        private readonly logger: AppLogger,
        private readonly calibrationRepository: AdaptiveDutyCycleCalibrationRepository,
        private readonly stepJobThrottler: StepJobThrottler,
        private readonly bootTuningReporter: BootTuningReporter,
    ) {}

    public async load(): Promise<void> {
        try {
            const calibration = this.stepJobThrottler.getCalibrationSnapshot();
            this.chargingSummary.set(
                `charging: pause ratio ${calibration.getChargingRatio().toFixed(2)} (${calibration.getChargingSessionsObserved()} sessions)`,
            );
            this.batterySummary.set(
                `battery: pause ratio ${calibration.getBatteryRatio().toFixed(2)} (${calibration.getBatterySessionsObserved()} sessions)`,
            );
            const baselineLongRtf = calibration.getBaselineLongRtf();
            if (baselineLongRtf === null) {
                this.baselineSummary.set('baseline long RTF: —');
            } else {
                this.baselineSummary.set(`baseline long RTF: ${baselineLongRtf.toFixed(3)}`);
            }
            const tuningLogFile = this.logger.getChannel(AppLogger.TUNING_CHANNEL).getFile();
            const sizeBytes = tuningLogFile.exists ? tuningLogFile.size : 0;
            this.logSizeSummary.set(`tuning logs: ${TuningConsoleState.formatBytes(sizeBytes)}`);
            this.error.set(null);
        } catch (error: unknown) {
            const message = ErrorMessage.describe(error);
            this.error.set(message);
            this.logger.error('[TuningConsoleState] load failed', { message });
        }
    }

    /** Builds the timestamped export file (profile snapshot header first)
     * and opens the system share sheet on it. */
    public async exportLogs(): Promise<void> {
        try {
            this.isLoading.set(true);
            const canShare = await Sharing.isAvailableAsync();
            if (!canShare) {
                throw new BenchmarkException('Sharing is not available on this device', 'SHARING_UNAVAILABLE');
            }
            const calibration = this.stepJobThrottler.getCalibrationSnapshot();
            const uri = await this.prepareExportFile(calibration.modelId, calibration);
            await Sharing.shareAsync(uri, { mimeType: 'application/json' });
            this.error.set(null);
        } catch (error: unknown) {
            const message = ErrorMessage.describe(error);
            this.error.set(message);
            this.logger.error('[TuningConsoleState] export failed', { message });
        } finally {
            this.isLoading.set(false);
        }
    }

    /** Clears the journal and the learned profile, then re-emits the boot
     * line: the next pass relearns from the neutral ratios. */
    public async resetData(): Promise<void> {
        try {
            this.isLoading.set(true);
            const tuningChannel = this.logger.getChannel(AppLogger.TUNING_CHANNEL);
            const tuningLogFile = tuningChannel.getFile();
            if (tuningLogFile.exists) {
                tuningLogFile.delete();
            }
            await this.calibrationRepository.deleteCalibration();
            this.stepJobThrottler.resetLearning();
            await this.bootTuningReporter.report(this.stepJobThrottler.getCalibrationSnapshot());
            await tuningChannel.flush();
            this.error.set(null);
            await this.load();
        } catch (error: unknown) {
            const message = ErrorMessage.describe(error);
            this.error.set(message);
            this.logger.error('[TuningConsoleState] reset failed', { message });
        } finally {
            this.isLoading.set(false);
        }
    }

    /** Builds the one-click export: a header line with the calibration
     * snapshot followed by every retained journal line, in a timestamped
     * file. Answers the export file URI for the share sheet. */
    private async prepareExportFile(modelId: string, calibration: object): Promise<string> {
        const now = new Date();
        const stamp = TuningConsoleState.getStampOf(now);
        const exportFile = new File(Paths.document, `tiro-tuning-${modelId}-${stamp}.jsonl`);
        const header = `${JSON.stringify({ ts: now.toISOString(), type: 'calibration_snapshot', calibration })}\n`;
        const tuningChannel = this.logger.getChannel(AppLogger.TUNING_CHANNEL);
        await tuningChannel.flush();
        const tuningLogFile = tuningChannel.getFile();
        const retained = tuningLogFile.exists ? await tuningLogFile.text() : '';
        await exportFile.write(`${header}${retained}`);

        return exportFile.uri;
    }

    private static getStampOf(date: Date): string {
        const pad = (value: number): string => String(value).padStart(2, '0');

        return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-${pad(date.getHours())}${pad(
            date.getMinutes(),
        )}`;
    }

    private static formatBytes(sizeBytes: number): string {
        if (sizeBytes < 1024) {
            return `${sizeBytes} B`;
        }
        if (sizeBytes < 1024 * 1024) {
            return `${(sizeBytes / 1024).toFixed(1)} KiB`;
        }

        return `${(sizeBytes / (1024 * 1024)).toFixed(2)} MiB`;
    }
}

Container.register(
    TuningConsoleState,
    () =>
        new TuningConsoleState(
            Container.get(AppLogger),
            Container.get(AdaptiveDutyCycleCalibrationRepository),
            Container.get(StepJobThrottler),
            Container.get(BootTuningReporter),
        ),
);
