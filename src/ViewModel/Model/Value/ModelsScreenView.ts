import type { CatalogModelView } from '@/ViewModel/Model/Value/CatalogModelView';

/** The models page's view: the four capability rows, the Wi-Fi progress line
 * and the load failure notice when the page could not read. */
export class ModelsScreenView {
    public constructor(
        public readonly rows: readonly CatalogModelView[],
        public readonly wifiLabel: string | null,
        public readonly errorLabel: string | null,
    ) {}
}
