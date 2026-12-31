import { Localization } from '@/Localization';
import { CalibrationStatus } from '@/ViewModel/Onboarding/Value/CalibrationStatus';
import { CalibrationStatusView } from '@/ViewModel/Onboarding/Value/CalibrationStatusView';

const localization = new Localization();
const Ll = localization.getTranslationFunctions(localization.getLocale());

const readingOf = (status: CalibrationStatus): CalibrationStatusView => CalibrationStatusView.of(Ll, status);

describe('CalibrationStatusView', () => {
    it('words the speaker-model download and flags it as waiting', () => {
        const reading = readingOf(CalibrationStatus.Downloading);

        expect(reading.status).toBe(CalibrationStatus.Downloading);
        expect(reading.statusLabel).toBe(Ll.download.speakerModel());
        expect(reading.actionLabel).toBe(Ll.onboarding.voiceProcessing());
        expect(reading.isDownloading()).toBe(true);
        expect(reading.isWaiting()).toBe(true);
        expect(reading.isStartEnabled()).toBe(false);
    });

    it('asks for the permission with no enabled action', () => {
        const reading = readingOf(CalibrationStatus.NeedsPermission);

        expect(reading.statusLabel).toBe(Ll.onboarding.permissionRequired());
        expect(reading.actionLabel).toBe(Ll.onboarding.startCalibration());
        expect(reading.isPermissionRequired()).toBe(true);
        expect(reading.isStartEnabled()).toBe(false);
    });

    it('words the processing phase with the same label on both surfaces', () => {
        const reading = readingOf(CalibrationStatus.Processing);

        expect(reading.statusLabel).toBe(Ll.onboarding.voiceProcessing());
        expect(reading.actionLabel).toBe(Ll.onboarding.voiceProcessing());
        expect(reading.isWaiting()).toBe(true);
        expect(reading.isStartEnabled()).toBe(false);
    });

    it('starts the calibration once ready', () => {
        const reading = readingOf(CalibrationStatus.Ready);

        expect(reading.statusLabel).toBe(Ll.onboarding.startCalibration());
        expect(reading.actionLabel).toBe(Ll.onboarding.startCalibration());
        expect(reading.isStartEnabled()).toBe(true);
    });

    it('asks to move away while the far capture awaits', () => {
        const reading = readingOf(CalibrationStatus.AwaitingFarCapture);

        expect(reading.statusLabel).toBe(Ll.onboarding.voiceMoveAwayNow());
        expect(reading.actionLabel).toBe(Ll.onboarding.voiceMoveAwayNow());
        expect(reading.isStartEnabled()).toBe(true);
    });

    it('words the close recording phase and flags it as recording', () => {
        const reading = readingOf(CalibrationStatus.RecordingClose);

        expect(reading.statusLabel).toBe(Ll.onboarding.voiceRecording());
        expect(reading.actionLabel).toBe(Ll.onboarding.voiceRecording());
        expect(reading.isRecording()).toBe(true);
        expect(reading.isStartEnabled()).toBe(false);
    });

    it('words the far recording phase and flags it as recording', () => {
        const reading = readingOf(CalibrationStatus.RecordingFar);

        expect(reading.statusLabel).toBe(Ll.onboarding.voiceRecordingFar());
        expect(reading.actionLabel).toBe(Ll.onboarding.voiceRecordingFar());
        expect(reading.isRecording()).toBe(true);
        expect(reading.isStartEnabled()).toBe(false);
    });

    it('keeps every phase outside the other flags', () => {
        const reading = readingOf(CalibrationStatus.Ready);

        expect(reading.isDownloading()).toBe(false);
        expect(reading.isPermissionRequired()).toBe(false);
        expect(reading.isRecording()).toBe(false);
        expect(reading.isWaiting()).toBe(false);
    });
});
