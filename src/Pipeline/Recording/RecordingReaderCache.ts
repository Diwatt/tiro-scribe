import { Container } from '@/Core/Container';
import { PcmSampleConverter } from '@/Math';
import { RecordingSampleReader } from './RecordingSampleReader';

/**
 * RecordingReaderCache - the recording reader of one pipeline pass, held
 * open across units and tied to ONE encounter: a unit of another encounter, or
 * a segment behind the read position, closes the held reader and the next
 * open restarts that encounter's recording from its beginning - the reader
 * never rewinds. The encounter binding lives in this one object, so no caller
 * keeps a reader/key pair coherent by hand.
 */
export class RecordingReaderCache {
    private reader: RecordingSampleReader | null = null;
    private encounterId: string | null = null;

    public constructor(private readonly sampleConverter: PcmSampleConverter) {}

    /** The open reader of the encounter's recording, reopened when the held
     * one belongs to another encounter or sits past the requested sample. */
    public async getReaderFor(encounterId: string, encryptedPath: string, startSample: number): Promise<RecordingSampleReader> {
        const isAnotherEncounter = this.reader != null && this.encounterId !== encounterId;
        const isPast = this.reader != null && this.reader.getReadPosition() > startSample;
        if (isAnotherEncounter || isPast) {
            await this.release();
        }
        if (this.reader == null) {
            this.reader = await RecordingSampleReader.open(encryptedPath, this.sampleConverter);
            this.encounterId = encounterId;
        }

        return this.reader;
    }

    /** The worker releases the pass when it stops or finishes. */
    public async release(): Promise<void> {
        if (this.reader == null) {
            return;
        }
        const reader = this.reader;
        this.reader = null;
        this.encounterId = null;
        await reader.close();
    }
}

Container.register(RecordingReaderCache, () => new RecordingReaderCache(Container.get(PcmSampleConverter)));
