import { isBluetoothHeadphonesConnectedSync, isWiredHeadphonesConnectedSync } from 'react-native-device-info';
import { Container } from '@/Core/Container';

/** The audio device the operating system may route the microphone to. */
export enum MicrophoneRouteKind {
    BuiltIn = 'builtIn',
    Bluetooth = 'bluetooth',
    Wired = 'wired',
    Unknown = 'unknown',
}

/**
 * Reads the connected audio device that may carry the microphone: a connected
 * Bluetooth headset answers Bluetooth (the conservative hint), a failed read
 * answers Unknown. The OS reports connected devices, not the routed input.
 */
export class MicrophoneRouteReader {
    public read(): MicrophoneRouteKind {
        try {
            if (isBluetoothHeadphonesConnectedSync()) {
                return MicrophoneRouteKind.Bluetooth;
            }
            if (isWiredHeadphonesConnectedSync()) {
                return MicrophoneRouteKind.Wired;
            }

            return MicrophoneRouteKind.BuiltIn;
        } catch {
            return MicrophoneRouteKind.Unknown;
        }
    }
}

Container.register(MicrophoneRouteReader, () => new MicrophoneRouteReader());
