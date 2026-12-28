/**
 * Fake entities for the DevConsole fixture tests. These mimics keep the fixture
 * tests isolated from the ORM and expose only the surface used by
 * src/DevConsole/FixtureLoader.
 */

import { CursorUnit } from '@/Entity/Value/CursorUnit';
import { EncounterStatus } from '@/Entity/Value/EncounterStatus';
import { ExecutionMode } from '@/Entity/Value/ExecutionMode';
import { PipelineStage } from '@/Entity/Value/PipelineStage';
import { StepKey } from '@/Entity/Value/StepKey';
import { QueueItemStatus } from '@/Entity/Value/QueueItemStatus';

export class FakeEncounter {
    private static sequence = 0;

    public readonly uuid: string;

    private readonly encryptedAudioPaths: string[] = [];
    private status: EncounterStatus = EncounterStatus.Recording;
    private totalDuration = 0;

    public constructor(
        public readonly therapistId: string,
        public readonly isIncognito: boolean,
    ) {
        FakeEncounter.sequence += 1;
        this.uuid = `encounter-uuid-${FakeEncounter.sequence}`;
    }

    public static create(therapistId: string, isIncognito = false): FakeEncounter {
        return new FakeEncounter(therapistId, isIncognito);
    }

    public addEncryptedAudioPathWithDuration(path: string, durationMs: number): void {
        this.encryptedAudioPaths.push(path);
        this.totalDuration += durationMs;
    }

    public setStatus(value: EncounterStatus): void {
        this.status = value;
    }

    public getUuid(): string {
        return this.uuid;
    }

    public getTherapistId(): string {
        return this.therapistId;
    }

    public getEncryptedAudioPaths(): string[] {
        return [...this.encryptedAudioPaths];
    }

    public getTotalDuration(): number {
        return this.totalDuration;
    }

    public getStatus(): EncounterStatus {
        return this.status;
    }
}

export class FakePatient {
    private static sequence = 0;

    public readonly uuid: string;

    public constructor(private readonly input: { encounterId: string }) {
        FakePatient.sequence += 1;
        this.uuid = `patient-uuid-${FakePatient.sequence}`;
    }

    public getEncounterId(): string {
        return this.input.encounterId;
    }

    public getBiocode(): string {
        return '';
    }

    public getUuid(): string {
        return this.uuid;
    }
}

export class FakeQueueItem {
    private static sequence = 0;

    public readonly uuid: string;

    public constructor(
        private readonly encounterId: string,
        private readonly encryptedAudioPath: string,
        private readonly step: StepKey = StepKey.Vad,
        private readonly pipelineStage: PipelineStage = PipelineStage.Waiting,
        private readonly status: QueueItemStatus = QueueItemStatus.Pending,
    ) {
        FakeQueueItem.sequence += 1;
        this.uuid = `queue-item-uuid-${FakeQueueItem.sequence}`;
    }

    public static createForStep(
        encounterId: string,
        encryptedAudioPath: string,
        step: StepKey,
        cursorUnit: CursorUnit,
        executionMode: ExecutionMode,
    ): FakeQueueItem {
        return new FakeQueueItem(encounterId, encryptedAudioPath, step);
    }

    public getEncounterId(): string {
        return this.encounterId;
    }

    public getEncryptedAudioPath(): string {
        return this.encryptedAudioPath;
    }

    public getStep(): StepKey {
        return this.step;
    }

    public getPipelineStage(): PipelineStage {
        return this.pipelineStage;
    }

    public getStatus(): QueueItemStatus {
        return this.status;
    }

    public getUuid(): string {
        return this.uuid;
    }
}
