import type { TranslationFunctions } from '@/Localization';
import { CalibrationStatus } from '@/ViewModel/Onboarding/Value/CalibrationStatus';

type Wording = (Ll: TranslationFunctions) => string;

/** One calibration phase as the onboarding voice step and the settings voice
 * page read it: the wording each surface prints, and the actions it allows. */
export class CalibrationStatusView {
    private static readonly ACTION_LABELS: Readonly<Record<CalibrationStatus, Wording>> = {
        [CalibrationStatus.AwaitingFarCapture]: (Ll) => Ll.onboarding.voiceMoveAwayNow(),
        [CalibrationStatus.Downloading]: (Ll) => Ll.onboarding.voiceProcessing(),
        [CalibrationStatus.NeedsPermission]: (Ll) => Ll.onboarding.startCalibration(),
        [CalibrationStatus.Processing]: (Ll) => Ll.onboarding.voiceProcessing(),
        [CalibrationStatus.Ready]: (Ll) => Ll.onboarding.startCalibration(),
        [CalibrationStatus.RecordingClose]: (Ll) => Ll.onboarding.voiceRecording(),
        [CalibrationStatus.RecordingFar]: (Ll) => Ll.onboarding.voiceRecordingFar(),
    };

    private static readonly STATUS_LABELS: Readonly<Record<CalibrationStatus, Wording>> = {
        [CalibrationStatus.AwaitingFarCapture]: (Ll) => Ll.onboarding.voiceMoveAwayNow(),
        [CalibrationStatus.Downloading]: (Ll) => Ll.download.speakerModel(),
        [CalibrationStatus.NeedsPermission]: (Ll) => Ll.onboarding.permissionRequired(),
        [CalibrationStatus.Processing]: (Ll) => Ll.onboarding.voiceProcessing(),
        [CalibrationStatus.Ready]: (Ll) => Ll.onboarding.startCalibration(),
        [CalibrationStatus.RecordingClose]: (Ll) => Ll.onboarding.voiceRecording(),
        [CalibrationStatus.RecordingFar]: (Ll) => Ll.onboarding.voiceRecordingFar(),
    };

    public constructor(
        public readonly status: CalibrationStatus,
        public readonly statusLabel: string,
        public readonly actionLabel: string,
    ) {}

    public static of(Ll: TranslationFunctions, status: CalibrationStatus): CalibrationStatusView {
        return new CalibrationStatusView(
            status,
            CalibrationStatusView.STATUS_LABELS[status](Ll),
            CalibrationStatusView.ACTION_LABELS[status](Ll),
        );
    }

    public isDownloading(): boolean {
        return this.status === CalibrationStatus.Downloading;
    }

    public isPermissionRequired(): boolean {
        return this.status === CalibrationStatus.NeedsPermission;
    }

    public isRecording(): boolean {
        return this.status === CalibrationStatus.RecordingClose || this.status === CalibrationStatus.RecordingFar;
    }

    public isStartEnabled(): boolean {
        return this.status === CalibrationStatus.Ready || this.status === CalibrationStatus.AwaitingFarCapture;
    }

    public isWaiting(): boolean {
        return this.status === CalibrationStatus.Downloading || this.status === CalibrationStatus.Processing;
    }
}
