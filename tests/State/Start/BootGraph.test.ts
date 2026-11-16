import { Container } from '@/Core/Container';
import { AppStartup } from '@/State/AppStartup';
import { AppBoot } from '@/State/Start/AppBoot';
import { Splash } from '@/State/Start/Splash';

describe('Boot graph', () => {
    // No jest.mock here: the real Container and the real factories must resolve,
    // with the database deliberately left uninitialized. The gate screen resolves
    // this whole graph during its first render, long before the vault unlock
    // initializes the database, so touching the ORM while building any of these
    // services breaks every cold boot.

    it('resolves every service the gate screen loads while the database is still uninitialized', () => {
        const appStartup = Container.get(AppStartup);
        const appBoot = Container.get(AppBoot);
        const splash = Container.get(Splash);

        expect(appStartup).toBeInstanceOf(AppStartup);
        expect(appBoot).toBeInstanceOf(AppBoot);
        expect(splash).toBeInstanceOf(Splash);
    });

    it('resolves AppStartup twice to the same instance', () => {
        expect(Container.get(AppStartup)).toBe(Container.get(AppStartup));
    });
});
