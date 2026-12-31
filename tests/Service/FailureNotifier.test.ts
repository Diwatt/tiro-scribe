jest.mock('@/Core/Container', () => ({
    Container: {
        register: jest.fn(),
        get: jest.fn(() => undefined),
    },
}));
jest.mock('react-native-toast-message', () => ({
    __esModule: true,
    default: { show: jest.fn() },
}));

import Toast from 'react-native-toast-message';
import { Localization } from '@/Localization';
import { FailureNotifier } from '@/Service/FailureNotifier';

describe('FailureNotifier', () => {
    const localization = new Localization();
    const display = new FailureNotifier(localization);

    it('shows the global error popup with the localized sentence', () => {
        display.notify((Ll) => Ll.encounterScreen.gone());

        expect(Toast.show).toHaveBeenCalledWith({
            type: 'error',
            text1: localization.getLL().encounterScreen.gone(),
        });
    });
});
