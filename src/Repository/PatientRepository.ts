import { Container } from '@/Core/Container';
import { Database } from '@/Database/Database';
import { Patient } from '@/Entity/Patient';
import { AbstractRepository } from './AbstractRepository';

export class PatientRepository extends AbstractRepository<Patient> {}

Container.register(PatientRepository, () => Database.getEntityManager().getRepository(Patient));
