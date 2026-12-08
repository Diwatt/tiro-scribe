import { SecureRecorder } from 'secure-recorder';
import { Container } from '@/Core/Container';
import { RecoveryStatus } from '@/Entity';
import type { RecordedAudioInspector } from './RecordedAudioInspector';
import { RecordedAudioInspection } from './Value/RecordedAudioInspection';

/**
 * SecureRecordedAudioInspector - one decrypted pass over the file: the
 * geometry answers the duration, the stream's last chunk carries the
 * terminator verdict. Chunks stay in RAM - nothing is written outside the
 * encrypted file.
 */
export class SecureRecordedAudioInspector implements RecordedAudioInspector {
    public async inspect(encryptedPath: string): Promise<RecordedAudioInspection> {
        const durationMs = await SecureRecorder.measureRecordedAudio(encryptedPath);
        const reader = await SecureRecorder.openDecryptedStream(encryptedPath);
        try {
            let recovery: RecoveryStatus | null = null;
            for await (const chunk of reader) {
                recovery = chunk.recovery === 'interrupted' ? RecoveryStatus.Interrupted : recovery;
            }

            return new RecordedAudioInspection(durationMs, recovery);
        } finally {
            await reader.close();
        }
    }
}

Container.register(SecureRecordedAudioInspector, () => new SecureRecordedAudioInspector());
