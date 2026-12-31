import {
    ProgressLineAction,
    ProgressLine,
    ProgressLineKind,
} from '@/ViewModel/Encounter/Sheet/Value/ProgressLine';

describe('ProgressLine', () => {
    it('builds the voice confirmation line opening the identification', () => {
        const line = ProgressLine.confirmVoice('Whose voice is this?');

        expect(line.kind).toBe(ProgressLineKind.ConfirmVoice);
        expect(line.title).toBe('Whose voice is this?');
        expect(line.detail).toBeNull();
        expect(line.action).toBe(ProgressLineAction.OpenIdentification);
    });

    it('builds a paused line opening the analysis', () => {
        const line = ProgressLine.paused('Analysis paused', 'Resumes on its own');

        expect(line.kind).toBe(ProgressLineKind.Paused);
        expect(line.title).toBe('Analysis paused');
        expect(line.detail).toBe('Resumes on its own');
        expect(line.action).toBe(ProgressLineAction.OpenAnalysis);
    });

    it('builds a running line', () => {
        const line = ProgressLine.running('Analysis in progress', 'Summary remains');

        expect(line.kind).toBe(ProgressLineKind.Running);
        expect(line.detail).toBe('Summary remains');
    });

    it('builds a waiting-for-charge line', () => {
        const line = ProgressLine.waitingForCharge('Waiting for a charge', 'Summary remains');

        expect(line.kind).toBe(ProgressLineKind.WaitingForCharge);
        expect(line.title).toBe('Waiting for a charge');
    });
});
