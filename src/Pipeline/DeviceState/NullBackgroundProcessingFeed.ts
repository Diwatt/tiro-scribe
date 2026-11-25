import { Container } from '@/Core/Container';
import type { BackgroundProcessingFeed, BackgroundProcessingSource } from './BackgroundProcessingFeed';

/**
 * NullBackgroundProcessingFeed - the BackgroundProcessingFeed in place until
 * the native daemons land (Android foreground service, iOS continued
 * processing): no window ever opens, the lifecycle's subscriptions stay
 * dormant.
 */
export class NullBackgroundProcessingFeed implements BackgroundProcessingFeed {
    public onWindowOpened(_listener: (source: BackgroundProcessingSource) => void): () => void {
        return () => {};
    }

    public onWindowClosing(_listener: (source: BackgroundProcessingSource) => void): () => void {
        return () => {};
    }
}

Container.register(NullBackgroundProcessingFeed, () => new NullBackgroundProcessingFeed());
