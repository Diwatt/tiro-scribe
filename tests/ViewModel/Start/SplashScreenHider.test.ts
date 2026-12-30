jest.mock('expo-splash-screen', () => ({
    hideAsync: jest.fn(),
}));

import { hideAsync } from 'expo-splash-screen';
import { SplashScreenHider } from '@/ViewModel/Start/SplashScreenHider';

describe('SplashScreenHider', () => {
    it('hides the native splash screen', async () => {
        await new SplashScreenHider().hide();

        expect(hideAsync).toHaveBeenCalledTimes(1);
    });

    it('never throws when the native splash is already gone', async () => {
        jest.mocked(hideAsync).mockRejectedValueOnce(new Error('no splash'));

        await expect(new SplashScreenHider().hide()).resolves.toBeUndefined();
    });
});
