import { Container } from '@/Core/Container';
import type { ModelDownload } from '@/InferenceModel/Installation/ModelDownload';
import { Localization } from '@/Localization';
import type { StoredModelView } from '@/ViewModel/ModelCatalog/Value/StoredModelView';
import { ModelFormatter } from '@/ViewModel/ModelCatalog/ModelFormatter';
import { ModelCatalogView } from './Value/ModelCatalogView';

/** ModelCatalogPresenter - the models page wording: the capability rows, the Wi-Fi
 * progress line, the load failure notice and the storage rows. */
export class ModelCatalogPresenter {
    public constructor(
        private readonly localization: Localization,
        private readonly modelsFormatter: ModelFormatter,
    ) {}

    public getStorageRows(downloads: readonly ModelDownload[]): readonly StoredModelView[] {
        return this.modelsFormatter.getStorageRows(downloads);
    }

    public getView(downloads: readonly ModelDownload[], isLoadFailed: boolean): ModelCatalogView {
        return new ModelCatalogView(
            this.modelsFormatter.getRows(downloads),
            this.modelsFormatter.getWifiLabel(downloads),
            isLoadFailed ? this.localization.getLL().models.loadFailed() : null,
        );
    }
}

Container.register(
    ModelCatalogPresenter,
    () => new ModelCatalogPresenter(Container.get(Localization), Container.get(ModelFormatter)),
);
