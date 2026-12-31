import type { Observable } from '@legendapp/state';
import { observable } from '@legendapp/state';
import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import { ErrorMessage } from '@/Exception';
import type { EncounterPreviewView } from '@/ViewModel/Encounter/List/Value/EncounterPreviewView';
import { EncounterPreviewFormatter } from './EncounterPreviewFormatter';
import { EncounterPreviewLoader } from './EncounterPreviewLoader';

/** EncounterListState - every encounter, newest first, with or without an attributed subject. */
export class EncounterListState {
    public readonly previews$: Observable<EncounterPreviewView[]> = observable<EncounterPreviewView[]>([]);

    public constructor(
        private readonly previewLoader: EncounterPreviewLoader,
        private readonly previewFormatter: EncounterPreviewFormatter,
        private readonly logger: AppLogger,
    ) {}

    public async load(): Promise<void> {
        try {
            const sources = await this.previewLoader.loadAll();
            this.previews$.set(this.previewFormatter.getPreviews(sources));
        } catch (error: unknown) {
            const message = ErrorMessage.describe(error);
            this.logger.error('[EncounterListState] load failed', { message });
        }
    }
}

Container.register(
    EncounterListState,
    () =>
        new EncounterListState(
            Container.get(EncounterPreviewLoader),
            Container.get(EncounterPreviewFormatter),
            Container.get(AppLogger),
        ),
);
