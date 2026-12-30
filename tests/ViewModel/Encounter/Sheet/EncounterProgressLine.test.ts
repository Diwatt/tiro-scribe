import {
    EncounterProgressAction,
    EncounterProgressLine,
    EncounterProgressLineKind,
} from '@/ViewModel/Encounter/Sheet/Value/EncounterProgressLine';

describe('EncounterProgressLine', () => {
    it('builds the voice confirmation line opening the identification', () => {
        const line = EncounterProgressLine.confirmVoice('Whose voice is this?');

        expect(line.kind).toBe(EncounterProgressLineKind.ConfirmVoice);
        expect(line.title).toBe('Whose voice is this?');
        expect(line.detail).toBeNull();
        expect(line.action).toBe(EncounterProgressAction.OpenIdentification);
    });

    it('builds a paused line opening the analysis', () => {
        const line = EncounterProgressLine.paused('Analysis paused', 'Resumes on its own');

        expect(line.kind).toBe(EncounterProgressLineKind.Paused);
        expect(line.title).toBe('Analysis paused');
        expect(line.detail).toBe('Resumes on its own');
        expect(line.action).toBe(EncounterProgressAction.OpenAnalysis);
    });

    it('builds a running line', () => {
        const line = EncounterProgressLine.running('Analysis in progress', 'Summary remains');

        expect(line.kind).toBe(EncounterProgressLineKind.Running);
        expect(line.detail).toBe('Summary remains');
    });

    it('builds a waiting-for-charge line', () => {
        const line = EncounterProgressLine.waitingForCharge('Waiting for a charge', 'Summary remains');

        expect(line.kind).toBe(EncounterProgressLineKind.WaitingForCharge);
        expect(line.title).toBe('Waiting for a charge');
    });
});
