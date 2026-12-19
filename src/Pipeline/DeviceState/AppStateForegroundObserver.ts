import { AppState } from 'react-native';
import { Container } from '@/Core/Container';

/**
 * AppStateForegroundObserver - the foreground announcements over react-native's
 * AppState: the change events carry the app state and 'active' is the
 * foreground. Subscribing while the app is active fires nothing: only a real
 * return announces.
 */
export class AppStateForegroundObserver {
    public onForeground(listener: () => void): () => void {
        const subscription = AppState.addEventListener('change', (status) => {
            if (status === 'active') {
                listener();
            }
        });

        return () => {
            subscription.remove();
        };
    }
}

Container.register(AppStateForegroundObserver, () => new AppStateForegroundObserver());
