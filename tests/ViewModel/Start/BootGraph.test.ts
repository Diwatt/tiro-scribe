import { Container } from '@/Core/Container';
import { AppStartup } from '@/ViewModel/Start/AppStartup';
import { SplashScreenHider } from '@/ViewModel/Start/SplashScreenHider';

describe('Boot graph', () => {
    // No jest.mock here: the real Container and the real factories must resolve,
    // with the database deliberately left uninitialized. The gate screen resolves
    // this whole graph during its first render, long before the vault unlock
    // initializes the database, so touching the ORM while building any of these
    // services breaks every cold boot.

    it('resolves every service the gate screen loads while the database is still uninitialized', () => {
        const appStartup = Container.get(AppStartup);
        const splash = Container.get(SplashScreenHider);

        expect(appStartup).toBeInstanceOf(AppStartup);
        expect(splash).toBeInstanceOf(SplashScreenHider);
    });

    it('resolves AppStartup twice to the same instance', () => {
        expect(Container.get(AppStartup)).toBe(Container.get(AppStartup));
    });
});
