import { Container } from '@/Core/Container';
import type { ModelDownload } from '@/InferenceModel/Installation/ModelDownload';
import { Localization } from '@/Localization';
import type { ModelStorageRow } from '@/ViewModel/Models/Value/ModelStorageRow';
import { ModelsFormatter } from '@/ViewModel/Models/ModelsFormatter';
import { ModelsScreenView } from './Value/ModelsScreenView';

/** ModelsPresenter - the models page wording: the capability rows, the Wi-Fi
 * progress line, the load failure notice and the storage rows. */
export class ModelsPresenter {
    public constructor(
        private readonly localization: Localization,
        private readonly modelsFormatter: ModelsFormatter,
    ) {}

    public getStorageRows(downloads: readonly ModelDownload[]): readonly ModelStorageRow[] {
        return this.modelsFormatter.getStorageRows(downloads);
    }

    public getView(downloads: readonly ModelDownload[], isLoadFailed: boolean): ModelsScreenView {
        return new ModelsScreenView(
            this.modelsFormatter.getRows(downloads),
            this.modelsFormatter.getWifiLabel(downloads),
            isLoadFailed ? this.localization.getLL().models.loadFailed() : null,
        );
    }
}

Container.register(
    ModelsPresenter,
    () => new ModelsPresenter(Container.get(Localization), Container.get(ModelsFormatter)),
);
