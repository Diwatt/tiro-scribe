import path from 'node:path';

/**
 * Checkout - the paths of the checkout every script works from. A script imports
 * them instead of resolving `import.meta.dirname` chains, so it moves without
 * touching its paths. ROOT is declared first: the other paths derive from it.
 */
export class Checkout {
    public static readonly ROOT: string = path.resolve(import.meta.dirname, '..');
    public static readonly ANDROID_DIRECTORY: string = path.join(Checkout.ROOT, 'android');
    public static readonly BUILD_STAMP_PATH: string = path.join(Checkout.ROOT, 'src/Core/BuildStamp.ts');
    public static readonly GOLDEN_DIRECTORY: string = path.join(Checkout.ROOT, 'e2e/golden');
}
