import { TranscriptSearchToken } from '@/Entity/TranscriptSearchToken';

describe(TranscriptSearchToken, () => {
    it('fills the field defaults and generates a uuid', () => {
        const token = new TranscriptSearchToken({
            chunkId: 'chunk-uuid-1',
            encounterId: 'encounter-uuid-1',
            speakerLabel: 'P',
            token: 'mere',
            phoneticCode: 'M600',
        });

        expect(token.getUuid()).toMatch(/^[0-9a-f-]{36}$/);
        expect(token.getChunkId()).toBe('chunk-uuid-1');
        expect(token.getEncounterId()).toBe('encounter-uuid-1');
        expect(token.getPatientId()).toBeNull();
        expect(token.getSpeakerLabel()).toBe('P');
        expect(token.getToken()).toBe('mere');
        expect(token.getPhoneticCode()).toBe('M600');
        expect(token.getTermCount()).toBe(0);
    });

    it('exposes every constructor value through its getter', () => {
        const token = new TranscriptSearchToken({
            uuid: 'token-uuid-1',
            chunkId: 'chunk-uuid-1',
            encounterId: 'encounter-uuid-1',
            patientId: 'patient-uuid-1',
            speakerLabel: 'P',
            token: 'mere',
            phoneticCode: 'M600',
            termCount: 3,
        });

        expect(token.getUuid()).toBe('token-uuid-1');
        expect(token.getChunkId()).toBe('chunk-uuid-1');
        expect(token.getEncounterId()).toBe('encounter-uuid-1');
        expect(token.getPatientId()).toBe('patient-uuid-1');
        expect(token.getSpeakerLabel()).toBe('P');
        expect(token.getToken()).toBe('mere');
        expect(token.getPhoneticCode()).toBe('M600');
        expect(token.getTermCount()).toBe(3);
    });
});
