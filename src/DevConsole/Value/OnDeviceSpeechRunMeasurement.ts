import type { ThermalStatus } from 'device-status';
import type * as Network from 'expo-network';
import type { SpeechStatement } from 'on-device-speech';

/** What one finished on-device speech run measured: the statements and the run
 * facts handed to the metrics writer (network state at both ends, thermal
 * delta, wall-clock). */
export class OnDeviceSpeechRunMeasurement {
    public constructor(
        public readonly locale: string,
        public readonly networkAfter: Network.NetworkState,
        public readonly networkBefore: Network.NetworkState,
        public readonly statements: readonly SpeechStatement[],
        public readonly thermalAfter: ThermalStatus,
        public readonly thermalBefore: ThermalStatus,
        public readonly wallMs: number,
        public readonly wavFileName: string,
    ) {}
}
