import type { Observable } from '@legendapp/state';
import { observable } from '@legendapp/state';
import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import type { EncounterPreview } from '@/Screen/Display';
import { EncounterPreviewLoader } from './EncounterPreviewLoader';

/** EncounterListState - every encounter, newest first, with or without an attributed subject. */
export class EncounterListState {
    public readonly previews$: Observable<EncounterPreview[]> = observable<EncounterPreview[]>([]);

    public constructor(
        private readonly previewLoader: EncounterPreviewLoader,
        private readonly logger: AppLogger,
    ) {}

    public async load(): Promise<void> {
        try {
            this.previews$.set(await this.previewLoader.loadAll());
        } catch (error: unknown) {
            const message = error instanceof Error ? error.message : String(error);
            this.logger.error('[EncounterListState] load failed', { message });
        }
    }
}

Container.register(
    EncounterListState,
    () => new EncounterListState(Container.get(EncounterPreviewLoader), Container.get(AppLogger)),
);
