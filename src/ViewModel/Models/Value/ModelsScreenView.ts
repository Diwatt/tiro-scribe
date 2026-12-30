import type { ModelRow } from '@/ViewModel/Models/Value/ModelRow';

/** The models page's view: the four capability rows, the Wi-Fi progress line
 * and the load failure notice when the page could not read. */
export class ModelsScreenView {
    public constructor(
        public readonly rows: readonly ModelRow[],
        public readonly wifiLabel: string | null,
        public readonly errorLabel: string | null,
    ) {}
}
