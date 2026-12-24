import { type Observable, observable } from '@legendapp/state';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { AppConfig } from '@/Core/AppConfig';
import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import { ErrorMessage } from '@/Exception';
import { AsrEngineKind } from './Contract/AsrEngineKind';

/**
 * AsrEngineSetting - which ASR engine the app runs: the EXPO_PUBLIC_ASR_ENGINE
 * default, overridden in development by the DevConsole choice persisted in
 * AsyncStorage. One source of truth shared by the catalogue selector, the
 * pipeline steps and the model registry.
 */
export class AsrEngineSetting {
    private static readonly STORAGE_KEY = 'dev-asr-engine';

    public readonly kind$: Observable<AsrEngineKind> = observable(AsrEngineKind.Whisper);

    public constructor(
        private readonly appConfig: AppConfig,
        private readonly logger: AppLogger,
    ) {
        this.kind$.set(AsrEngineSetting.parseKind(appConfig.asrEngine));
    }

    public getKind(): AsrEngineKind {
        return this.kind$.get();
    }

    /** Applies a persisted DevConsole override (development builds only). */
    public async load(): Promise<void> {
        if (!this.appConfig.isDev) {
            return;
        }
        try {
            const stored = await AsyncStorage.getItem(AsrEngineSetting.STORAGE_KEY);
            if (stored != null) {
                this.kind$.set(AsrEngineSetting.parseKind(stored));
            }
        } catch (error: unknown) {
            this.logger.warn('[AsrEngineSetting] persisted engine read failed', {
                message: ErrorMessage.describe(error),
            });
        }
    }

    public static parseKind(raw: string | undefined): AsrEngineKind {
        return raw === AsrEngineKind.ParakeetUltra ? AsrEngineKind.ParakeetUltra : AsrEngineKind.Whisper;
    }

    public async select(kind: AsrEngineKind): Promise<void> {
        this.kind$.set(kind);
        if (!this.appConfig.isDev) {
            return;
        }
        try {
            await AsyncStorage.setItem(AsrEngineSetting.STORAGE_KEY, kind);
        } catch (error: unknown) {
            this.logger.warn('[AsrEngineSetting] persisted engine write failed', {
                message: ErrorMessage.describe(error),
            });
        }
    }
}

Container.register(AsrEngineSetting, () => new AsrEngineSetting(Container.get(AppConfig), Container.get(AppLogger)));
