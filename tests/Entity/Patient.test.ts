import { Patient } from '@/Entity/Patient';

describe('Patient (entity)', () => {
    it('applies defaults on construction', () => {
        const patient = new Patient();
        expect(patient.getUuid()).toHaveLength(36);
        expect(patient.getBiocode()).toEqual([]);
        expect(patient.getServerPatientUuid()).toBeNull();
    });

    it('carries the projected biocode across sessions', () => {
        const patient = new Patient({ biocode: [0.9, 0.1] });
        expect(patient.getBiocode()).toEqual([0.9, 0.1]);
    });

    it('round-trips the server patient uuid', () => {
        const patient = new Patient();
        patient.setServerPatientUuid('srv-123');
        expect(patient.getServerPatientUuid()).toBe('srv-123');
    });
});
