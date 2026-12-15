import { EncounterAcousticQuality } from '@/Entity/EncounterAcousticQuality';

describe('EncounterAcousticQuality (entity)', () => {
    it('applies neutral defaults on construction', () => {
        const quality = new EncounterAcousticQuality({ encounterId: 'e-1' });

        expect(quality.getUuid()).toHaveLength(36);
        expect(quality.getEncounterId()).toBe('e-1');
        expect(quality.getSnrDb()).toBeNull();
        expect(quality.getSpeechLevelDbfs()).toBeNull();
        expect(quality.getNoiseFloorDbfs()).toBeNull();
        expect(quality.getDeviceModel()).toBe('');
        expect(quality.getDspVersion()).toBe('');
    });

    it('keeps the session acoustic quality and its device identity', () => {
        const quality = new EncounterAcousticQuality({
            uuid: 'uuid-1',
            encounterId: 'e-1',
            snrDb: 22.5,
            speechLevelDbfs: -18,
            noiseFloorDbfs: -40.5,
            deviceModel: 'iPad14,5',
            dspVersion: 'prosody-dsp@2.0.0',
        });

        expect(quality.getUuid()).toBe('uuid-1');
        expect(quality.getSnrDb()).toBe(22.5);
        expect(quality.getSpeechLevelDbfs()).toBe(-18);
        expect(quality.getNoiseFloorDbfs()).toBe(-40.5);
        expect(quality.getDeviceModel()).toBe('iPad14,5');
        expect(quality.getDspVersion()).toBe('prosody-dsp@2.0.0');
    });

    it('overwrites the quality in place, keeping the row identity', () => {
        const quality = new EncounterAcousticQuality({
            uuid: 'uuid-1',
            encounterId: 'e-1',
            snrDb: 15,
            deviceModel: 'Pixel 10a',
        });
        const next = new EncounterAcousticQuality({
            uuid: 'uuid-2',
            encounterId: 'e-1',
            snrDb: 25,
            speechLevelDbfs: -20,
            noiseFloorDbfs: -45,
            deviceModel: 'Pixel 10a',
            dspVersion: 'prosody-dsp@2.0.0',
        });

        quality.applyQuality(next);

        expect(quality.getUuid()).toBe('uuid-1');
        expect(quality.getEncounterId()).toBe('e-1');
        expect(quality.getSnrDb()).toBe(25);
        expect(quality.getSpeechLevelDbfs()).toBe(-20);
        expect(quality.getNoiseFloorDbfs()).toBe(-45);
        expect(quality.getDspVersion()).toBe('prosody-dsp@2.0.0');
    });
});
