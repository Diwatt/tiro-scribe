import AsyncStorage from '@react-native-async-storage/async-storage';
import type { AppConfig } from '@/Core/AppConfig';
import type { AppLogger } from '@/Core/AppLogger';
import { AsrEngineKind, AsrEngineSetting } from '@/InferenceModel/Asr';

const mockGetItem = AsyncStorage.getItem as jest.Mock;
const mockSetItem = AsyncStorage.setItem as jest.Mock;

const makeConfig = (asrEngine = 'whisper', isDev = true): AppConfig =>
    ({ asrEngine, isDev }) as unknown as AppConfig;

const makeLogger = (): AppLogger =>
    ({ debug: jest.fn(), error: jest.fn(), info: jest.fn(), warn: jest.fn() }) as unknown as AppLogger;

describe(AsrEngineSetting, () => {
    it('starts on the environment engine', () => {
        const setting = new AsrEngineSetting(makeConfig('whisper'), makeLogger());

        expect(setting.getKind()).toBe(AsrEngineKind.Whisper);
    });

    it('starts on the Parakeet engine when the environment selects it', () => {
        const setting = new AsrEngineSetting(makeConfig('parakeet-ultra'), makeLogger());

        expect(setting.getKind()).toBe(AsrEngineKind.ParakeetUltra);
    });

    it('falls back to Whisper for an unknown environment value', () => {
        const setting = new AsrEngineSetting(makeConfig('unknown-engine'), makeLogger());

        expect(setting.getKind()).toBe(AsrEngineKind.Whisper);
    });

    describe('parseKind', () => {
        it('reads the Parakeet tag', () => {
            expect(AsrEngineSetting.parseKind('parakeet-ultra')).toBe(AsrEngineKind.ParakeetUltra);
        });

        it('falls back to Whisper for any other tag', () => {
            expect(AsrEngineSetting.parseKind('whisper')).toBe(AsrEngineKind.Whisper);
            expect(AsrEngineSetting.parseKind(undefined)).toBe(AsrEngineKind.Whisper);
        });
    });

    describe('load', () => {
        it('does nothing in a release build', async () => {
            const setting = new AsrEngineSetting(makeConfig('whisper', false), makeLogger());

            await setting.load();

            expect(mockGetItem).not.toHaveBeenCalled();
            expect(setting.getKind()).toBe(AsrEngineKind.Whisper);
        });

        it('keeps the current engine when no override was persisted', async () => {
            mockGetItem.mockResolvedValueOnce(null);
            const setting = new AsrEngineSetting(makeConfig('whisper'), makeLogger());

            await setting.load();

            expect(mockGetItem).toHaveBeenCalledWith('dev-asr-engine');
            expect(setting.getKind()).toBe(AsrEngineKind.Whisper);
        });

        it('applies a persisted Parakeet override', async () => {
            mockGetItem.mockResolvedValueOnce('parakeet-ultra');
            const setting = new AsrEngineSetting(makeConfig('whisper'), makeLogger());

            await setting.load();

            expect(setting.getKind()).toBe(AsrEngineKind.ParakeetUltra);
        });

        it('logs a warning and keeps the current engine when the read fails', async () => {
            mockGetItem.mockRejectedValueOnce(new Error('storage down'));
            const logger = makeLogger();
            const setting = new AsrEngineSetting(makeConfig('whisper'), logger);

            await setting.load();

            expect(setting.getKind()).toBe(AsrEngineKind.Whisper);
            expect(logger.warn).toHaveBeenCalledWith(
                '[AsrEngineSetting] persisted engine read failed',
                expect.objectContaining({ message: 'storage down' }),
            );
        });
    });

    describe('select', () => {
        it('switches the engine and persists the choice in development', async () => {
            const setting = new AsrEngineSetting(makeConfig('whisper'), makeLogger());

            await setting.select(AsrEngineKind.ParakeetUltra);

            expect(setting.getKind()).toBe(AsrEngineKind.ParakeetUltra);
            expect(mockSetItem).toHaveBeenCalledWith('dev-asr-engine', AsrEngineKind.ParakeetUltra);
        });

        it('switches the engine without persisting in a release build', async () => {
            const setting = new AsrEngineSetting(makeConfig('whisper', false), makeLogger());

            await setting.select(AsrEngineKind.ParakeetUltra);

            expect(setting.getKind()).toBe(AsrEngineKind.ParakeetUltra);
            expect(mockSetItem).not.toHaveBeenCalled();
        });

        it('logs a warning when the persistence write fails', async () => {
            mockSetItem.mockRejectedValueOnce(new Error('disk full'));
            const logger = makeLogger();
            const setting = new AsrEngineSetting(makeConfig('whisper'), logger);

            await setting.select(AsrEngineKind.ParakeetUltra);

            expect(setting.getKind()).toBe(AsrEngineKind.ParakeetUltra);
            expect(logger.warn).toHaveBeenCalledWith(
                '[AsrEngineSetting] persisted engine write failed',
                expect.objectContaining({ message: 'disk full' }),
            );
        });
    });
});
