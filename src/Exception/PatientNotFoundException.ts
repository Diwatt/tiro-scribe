import { TiroScribeException } from './TiroScribeException';

export class PatientNotFoundException extends TiroScribeException {
    public constructor(patientUuid: string) {
        super(`Patient not found: ${patientUuid}`, 'PATIENT_NOT_FOUND', undefined, { patientUuid });
        this.name = 'PatientNotFoundException';
    }
}
