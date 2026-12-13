jest.mock('@/Core/Container', () => ({ Container: { register: jest.fn() } }));
jest.mock('react-native-device-info', () => ({
    isBluetoothHeadphonesConnectedSync: jest.fn(),
    isWiredHeadphonesConnectedSync: jest.fn(),
}));

import { isBluetoothHeadphonesConnectedSync, isWiredHeadphonesConnectedSync } from 'react-native-device-info';
import { MicrophoneRouteKind, MicrophoneRouteReader } from '@/Service/MicrophoneRouteReader';

const mockIsBluetooth = isBluetoothHeadphonesConnectedSync as jest.Mock;
const mockIsWired = isWiredHeadphonesConnectedSync as jest.Mock;

describe('MicrophoneRouteReader', () => {
    let reader: MicrophoneRouteReader;

    beforeEach(() => {
        jest.clearAllMocks();
        reader = new MicrophoneRouteReader();
    });

    it('reads Bluetooth when a Bluetooth headset is connected', () => {
        mockIsBluetooth.mockReturnValue(true);
        mockIsWired.mockReturnValue(false);

        expect(reader.read()).toBe(MicrophoneRouteKind.Bluetooth);
    });

    it('reads Wired when only a wired headset is connected', () => {
        mockIsBluetooth.mockReturnValue(false);
        mockIsWired.mockReturnValue(true);

        expect(reader.read()).toBe(MicrophoneRouteKind.Wired);
    });

    it('reads BuiltIn when no external audio device is connected', () => {
        mockIsBluetooth.mockReturnValue(false);
        mockIsWired.mockReturnValue(false);

        expect(reader.read()).toBe(MicrophoneRouteKind.BuiltIn);
    });

    it('reads Unknown when the OS query fails', () => {
        mockIsBluetooth.mockImplementation(() => {
            throw new Error('audio service unavailable');
        });

        expect(reader.read()).toBe(MicrophoneRouteKind.Unknown);
    });
});
