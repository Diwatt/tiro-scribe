import * as Device from 'expo-device';
import { Container } from '@/Core/Container';

/**
 * DeviceModelReader - the stable device model id that keeps patient baselines
 * comparable: expo-device modelId when the platform exposes it, the public
 * model name otherwise. Never the user-given device name. An unknown model
 * reads as the empty string and never matches a baseline.
 */
export class DeviceModelReader {
    public read(): string {
        const modelId = Device.modelId;
        const modelName = Device.modelName;

        return modelId ?? modelName ?? '';
    }
}

Container.register(DeviceModelReader, () => new DeviceModelReader());
