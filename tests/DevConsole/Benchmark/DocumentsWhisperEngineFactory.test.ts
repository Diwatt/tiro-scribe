// The gate's global mock replaces the whole module: restore the real one so the
// availability gate runs against jest-expo's in-memory filesystem.
jest.mock('expo-file-system', () => jest.requireActual('expo-file-system'));

// the native module throws at import time without a JSI runtime; the availability
// gate stops every load before the native loader is reached
const mockLoadModel = jest.fn();
const mockTensor = jest.fn();
jest.mock('react-native-executorch', () => ({
    loadModel: (...args: unknown[]) => mockLoadModel(...args),
    tensor: (...args: unknown[]) => mockTensor(...args),
    wrapAsync: (fn: (...args: unknown[]) => unknown) => async (...args: unknown[]) => fn(...args),
}));

import { File, Paths } from 'expo-file-system';
import type { AppLogger } from '@/Core/AppLogger';
import { AsrException, ModelUnavailableException } from '@/Exception';
import { DocumentsWhisperEngineFactory } from '@/DevConsole/Benchmark/DocumentsWhisperEngineFactory';

describe('DocumentsWhisperEngineFactory', () => {
    const factory = new DocumentsWhisperEngineFactory(
        { debug: jest.fn(), error: jest.fn(), info: jest.fn(), warn: jest.fn(), getChannel: jest.fn(() => ({ logEvent: jest.fn(), getFile: jest.fn() })) } as unknown as AppLogger,
    );
    const documentsPath = Paths.document.uri.replace('file://', '');
    const encoderPath = `${documentsPath}${DocumentsWhisperEngineFactory.DEFAULT_ENCODER_FILE}`;
    const statePath = `${documentsPath}${DocumentsWhisperEngineFactory.DEFAULT_STATE_FILE}`;
    const tokenizerFiles = ['generation_config.json', 'added_tokens.json', 'vocab.json'];
    const tokenizerContents: Record<string, string> = {
        'generation_config.json':
            '{"eos_token_id":1,"decoder_start_token_id":2,"no_timestamps_token_id":3,"suppress_tokens":[],' +
            '"begin_suppress_tokens":[],"max_initial_timestamp_index":1,"lang_to_id":{"fr":4},"task_to_id":{"transcribe":5}}',
        'added_tokens.json': '{"<|endoftext|>":1,"<|6.00|>":6}',
        'vocab.json': '{"hello":0}',
    };

    const seedProgram = (path: string): void => {
        const file = new File(`file://${path}`);
        file.parentDirectory.create({ intermediates: true, idempotent: true });
        file.write(new Uint8Array([1]));
    };

    const seedTokenizers = (): void => {
        for (const name of tokenizerFiles) {
            const file = new File(`file://${documentsPath}${name}`);
            file.parentDirectory.create({ intermediates: true, idempotent: true });
            file.write(new TextEncoder().encode(tokenizerContents[name] ?? ''));
        }
    };

    const cleanup = async (): Promise<void> => {
        for (const path of [encoderPath, statePath, ...tokenizerFiles.map((name) => `${documentsPath}${name}`)]) {
            const file = new File(`file://${path}`);
            if (file.exists) {
                await file.delete();
            }
        }
    };

    afterEach(() => {
        return cleanup();
    });

    it('hands the programs to the backend gate, which reports them missing as model-unavailable', async () => {
        seedTokenizers();
        const engine = await factory.create();

        await expect(engine.initialize()).rejects.toThrow(ModelUnavailableException);
        await expect(engine.initialize()).rejects.toThrow(encoderPath);
        expect(mockLoadModel).not.toHaveBeenCalled();
    });

    it('hands the explicit bench paths to the same gate', async () => {
        seedTokenizers();
        const engine = await factory.create('/models/absent-encoder.pte', '/models/absent-state.pte');

        await expect(engine.initialize()).rejects.toThrow(ModelUnavailableException);
        expect(mockLoadModel).not.toHaveBeenCalled();
    });

    it('surfaces the missing tokenizer assets as its own error once the programs exist', async () => {
        seedProgram(encoderPath);
        seedProgram(statePath);

        // the programs pass the gate at initialize time: the factory reaches the
        // tokenizer files, which stay absent here, so the known downstream error surfaces
        await expect(factory.create()).rejects.toThrow(AsrException);
        await expect(factory.create()).rejects.not.toThrow(ModelUnavailableException);
    });
});
