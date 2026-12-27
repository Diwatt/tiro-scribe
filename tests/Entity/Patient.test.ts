import { Patient } from '@/Entity/Patient';

describe('Patient (entity)', () => {
    it('applies defaults on construction', () => {
        const patient = new Patient();
        expect(patient.getUuid()).toHaveLength(36);
        expect(patient.getBiocode()).toEqual([]);
        expect(patient.getBiocodeModelVersion()).toBe('');
        expect(patient.getBiocodeWeight()).toBe(1);
        expect(patient.getDisplayRank()).toBe(0);
        expect(patient.getIsConfirmed()).toBe(true);
        expect(patient.getServerPatientUuid()).toBeNull();
    });

    it('carries the projected biocode across sessions', () => {
        const patient = new Patient({ biocode: [0.9, 0.1] });
        expect(patient.getBiocode()).toEqual([0.9, 0.1]);
    });

    it('round-trips the speaker model version of the biocode', () => {
        const patient = new Patient({ biocodeModelVersion: 'speaker-campp@1.2.0' });
        expect(patient.getBiocodeModelVersion()).toBe('speaker-campp@1.2.0');

        patient.setBiocodeModelVersion('speaker-campp@1.3.0');
        expect(patient.getBiocodeModelVersion()).toBe('speaker-campp@1.3.0');
    });

    it('round-trips the server patient uuid', () => {
        const patient = new Patient();
        patient.setServerPatientUuid('srv-123');
        expect(patient.getServerPatientUuid()).toBe('srv-123');
    });


    it('round-trips the confirmation, weight and display rank', () => {
        const patient = new Patient({ isConfirmed: false });
        expect(patient.getIsConfirmed()).toBe(false);

        patient.setIsConfirmed(true);
        patient.setBiocodeWeight(3);
        patient.setDisplayRank(7);

        expect(patient.getIsConfirmed()).toBe(true);
        expect(patient.getBiocodeWeight()).toBe(3);
        expect(patient.getDisplayRank()).toBe(7);
    });

    it('folds a confirmed session into the cumulative unit biocode', () => {
        const patient = new Patient({ biocode: [1, 0], biocodeWeight: 1, isConfirmed: true });

        patient.mergeBiocode([0, 1], 1);

        expect(patient.getBiocode()[0]).toBeCloseTo(Math.SQRT1_2, 5);
        expect(patient.getBiocode()[1]).toBeCloseTo(Math.SQRT1_2, 5);
        expect(patient.getBiocodeWeight()).toBe(2);
    });

    it('leaves a provisional patient biocode untouched when a session arrives', () => {
        const patient = new Patient({ biocode: [1, 0], biocodeWeight: 1, isConfirmed: false });

        patient.mergeBiocode([0, 1], 3);

        expect(patient.getBiocode()).toEqual([1, 0]);
        expect(patient.getBiocodeWeight()).toBe(1);
    });

    it('initialises an empty biocode from the first merged session', () => {
        const patient = new Patient({ biocode: [], isConfirmed: true });

        patient.mergeBiocode([0, 1], 2);

        expect(patient.getBiocode()).toEqual([0, 1]);
        expect(patient.getBiocodeWeight()).toBe(2);
    });
});
