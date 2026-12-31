import { Patient } from '@/Entity/Patient';
import { InvalidMemorableLabelException } from '@/Exception';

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
        expect(patient.getMemorableLabel()).toBeNull();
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

    it('stores the trimmed symbolic label without touching the display rank', () => {
        const patient = new Patient({ displayRank: 4 });

        patient.setMemorableLabel('  The Wolf Man  ');

        expect(patient.getMemorableLabel()).toBe('The Wolf Man');
        expect(patient.getDisplayRank()).toBe(4);
    });

    it('clears the memorable label on a blank value', () => {
        const patient = new Patient({ memorableLabel: 'The Wolf Man' });

        patient.setMemorableLabel('   ');

        expect(patient.getMemorableLabel()).toBeNull();
    });

    it('reads a raw stored label trimmed', () => {
        const patient = new Patient({ memorableLabel: '  The Wolf Man  ' });

        expect(patient.getMemorableLabel()).toBe('The Wolf Man');
    });

    it('reads a blank stored label as no label', () => {
        const patient = new Patient({ memorableLabel: '   ' });

        expect(patient.getMemorableLabel()).toBeNull();
    });

    it('clears the memorable label on null', () => {
        const patient = new Patient({ memorableLabel: 'The Wolf Man' });

        patient.setMemorableLabel(null);

        expect(patient.getMemorableLabel()).toBeNull();
    });

    it('refuses a memorable label longer than its maximum length', () => {
        const patient = new Patient();

        expect(() => patient.setMemorableLabel('a'.repeat(Patient.MEMORABLE_LABEL_MAX_LENGTH + 1))).toThrow(
            InvalidMemorableLabelException,
        );
        expect(patient.getMemorableLabel()).toBeNull();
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

    it('folds a session into a provisional patient biocode too', () => {
        const patient = new Patient({ biocode: [1, 0], biocodeWeight: 1, isConfirmed: false });

        patient.mergeBiocode([0, 1], 3);

        expect(patient.getBiocode()[0]).toBeCloseTo(0.316228, 5);
        expect(patient.getBiocode()[1]).toBeCloseTo(0.948683, 5);
        expect(patient.getBiocodeWeight()).toBe(4);
        expect(patient.getIsConfirmed()).toBe(false);
    });

    it('initialises an empty biocode from the first merged session', () => {
        const patient = new Patient({ biocode: [], isConfirmed: true });

        patient.mergeBiocode([0, 1], 2);

        expect(patient.getBiocode()).toEqual([0, 1]);
        expect(patient.getBiocodeWeight()).toBe(2);
    });
});
