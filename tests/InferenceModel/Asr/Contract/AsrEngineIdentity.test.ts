/**
 * AsrEngineIdentity tests. The native hash is stubbed: the unit under test is
 * the checksum policy (sorted digests, newline-joined), not the sha256 primitive.
 */

jest.mock('react-native-quick-crypto', () => {
    const captured: string[] = [];
    return {
        // plain functions: the global restoreMocks must find nothing to wipe
        createHash: () => ({
            update: (text: string) => {
                captured.push(text);
                return { digest: () => 'stub-digest-hex' };
            },
        }),
        captured,
    };
});

import type { ModelConfig } from '@/Api';
import { AsrEngineIdentity } from '@/InferenceModel/Asr';

const quickCrypto = jest.requireMock('react-native-quick-crypto') as {
    captured: string[];
};

const makeConfig = (fileHashes: readonly string[]): ModelConfig =>
    ({
        capability: 'asr',
        id: 'asr-whisper-large-v3-turbo-int8',
        version: '3.1',
        files: fileHashes.map((hash) => ({ url: `https://cdn.example/${hash}.bin`, hash, sizeBytes: 1024 })),
        minAppVersion: '0.0.0',
    }) as ModelConfig;

describe('AsrEngineIdentity', () => {
    beforeEach(() => {
        quickCrypto.captured.length = 0;
    });

    it('keeps the name@version invalidation key', () => {
        expect(new AsrEngineIdentity('asr-whisper-large-v3-turbo-int8', '3.1').getNameAndVersion()).toBe(
            'asr-whisper-large-v3-turbo-int8@3.1',
        );
    });

    it('defaults the bundle checksum to empty for engines built outside the catalogue', () => {
        expect(new AsrEngineIdentity('bench-whisper', '8da8w-v2').bundleChecksum).toBe('');
    });

    describe('fromConfig', () => {
        it('builds the identity from the catalogue id and version', () => {
            const identity = AsrEngineIdentity.fromConfig(makeConfig(['aa']));

            expect(identity.name).toBe('asr-whisper-large-v3-turbo-int8');
            expect(identity.version).toBe('3.1');
        });

        it('hashes the sorted digests joined by newlines and returns the digest hex', () => {
            const identity = AsrEngineIdentity.fromConfig(makeConfig(['cc', 'aa', 'bb']));

            expect(quickCrypto.captured).toEqual(['aa\nbb\ncc']);
            expect(identity.bundleChecksum).toBe('stub-digest-hex');
        });

        it('is order-independent: shuffling the files keeps the checksum', () => {
            const first = AsrEngineIdentity.fromConfig(makeConfig(['aa', 'bb', 'cc']));
            const second = AsrEngineIdentity.fromConfig(makeConfig(['cc', 'aa', 'bb']));

            expect(first.bundleChecksum).toBe(second.bundleChecksum);
            expect(quickCrypto.captured[0]).toBe(quickCrypto.captured[1]);
        });

        it('changes when one file digest changes', () => {
            AsrEngineIdentity.fromConfig(makeConfig(['aa', 'bb']));

            AsrEngineIdentity.fromConfig(makeConfig(['aa', 'zz']));

            expect(quickCrypto.captured[0]).not.toBe(quickCrypto.captured[1]);
        });
    });
});
