import { Container } from '@/Core/Container';

/**
 * Splash – Hides the native splash screen, tolerating its absence: the
 * expo-splash-screen module is optional and hiding may run after the native
 * splash already went away.
 */
export class Splash {
    public async hide(): Promise<void> {
        try {
            const SplashScreen = await import('expo-splash-screen');
            await SplashScreen.hideAsync();
        } catch {
            // expo-splash-screen optional
        }
    }
}

Container.register(Splash, () => new Splash());
