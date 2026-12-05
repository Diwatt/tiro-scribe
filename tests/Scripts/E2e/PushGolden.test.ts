import { PushGolden } from '../../../scripts/E2e/PushGolden';
import { AdbTarget } from '../../../scripts/AdbTarget';

jest.mock('../../../scripts/Checkout', () => ({
    Checkout: { ROOT: '/virtual-checkout', GOLDEN_DIRECTORY: '/virtual-checkout/e2e/golden' },
}));
jest.mock('../../../scripts/AdbTarget', () => {
    const AdbTarget = jest.fn();
    AdbTarget.prototype.host = jest.fn();
    AdbTarget.prototype.runAsShell = jest.fn(() => '');
    AdbTarget.prototype.runAs = jest.fn(() => 'deadbeef  file');
    return { AdbTarget };
});

const hostMock = (): jest.Mock => (AdbTarget.prototype as unknown as { host: jest.Mock }).host;

describe(PushGolden, () => {
    it('pushes the android transcript golden to a pixel device', () => {
        PushGolden.run('pixel');

        expect(hostMock()).toHaveBeenCalledWith([
            'push',
            '/virtual-checkout/e2e/golden/extract_w03.text.android.json',
            '/data/local/tmp/e2e_reference_w03.text.json',
        ]);
    });

    it('refuses an unknown platform and names the known ones', () => {
        expect(() => PushGolden.run('windows')).toThrow(
            "Unknown platform 'windows'. Usage: node scripts/E2e/PushGolden.ts android|pixel|ios",
        );
    });
});
