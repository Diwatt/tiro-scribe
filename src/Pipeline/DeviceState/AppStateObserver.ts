import { AppState, type AppStateStatus } from 'react-native';
import { Container } from '@/Core/Container';

/**
 * AppStateObserver - the app-state announcements over react-native's AppState:
 * 'active' is the foreground, 'background' the app left the screen (home key,
 * screen lock). Subscribing while the app is in the same state fires nothing:
 * only a real transition announces.
 */
export class AppStateObserver {
    public onForeground(listener: () => void): () => void {
        return this.subscribe('active', listener);
    }

    public onBackground(listener: () => void): () => void {
        return this.subscribe('background', listener);
    }

    private subscribe(status: AppStateStatus, listener: () => void): () => void {
        const subscription = AppState.addEventListener('change', (nextStatus) => {
            if (nextStatus === status) {
                listener();
            }
        });

        return () => {
            subscription.remove();
        };
    }
}

Container.register(AppStateObserver, () => new AppStateObserver());
