import type { StorageShare } from '@/ViewModel/Settings/Value/StorageShare';

/** The storage page's view: the total size label and the usage shares. */
export class SettingsStorageView {
    public constructor(
        public readonly totalLabel: string,
        public readonly shares: readonly StorageShare[],
    ) {}
}
