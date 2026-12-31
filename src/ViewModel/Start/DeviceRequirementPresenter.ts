import * as Device from 'expo-device';
import semver from 'semver';
import { Platform } from 'react-native';
import { Container } from '@/Core/Container';
import type { TranslationFunctions } from '@/Localization';
import { Localization } from '@/Localization';
import { DecimalLabel } from '@/Localization';
import { DeviceRequirement } from '@/Service/Value/DeviceRequirement';
import { DEFAULT_MATRIX, type PlatformMinimum } from '@/Security';

/**
 * DeviceRequirementPresenter - the three hardware criteria shown when the gate
 * rejects the phone: memory, system and processor, each with the real value of
 * this device beside the threshold that blocks it.
 */
export class DeviceRequirementPresenter {
    private static readonly ANDROID_NAME = 'Android';
    private static readonly BYTES_PER_GIGABYTE = 1024 ** 3;
    private static readonly IOS_NAME = 'iOS';
    private static readonly SIXTY_FOUR_BIT_PATTERN = /arm64|x86_64/i;

    public constructor(private readonly localization: Localization) {}

    public read(): DeviceRequirement[] {
        const platform = Platform.OS === 'android' ? 'android' : 'ios';
        const requirements = DEFAULT_MATRIX[platform];
        const incompatible = this.localization.getLL().incompatible;
        const osName =
            platform === 'ios'
                ? (Device.osName ?? '').trim() || DeviceRequirementPresenter.IOS_NAME
                : DeviceRequirementPresenter.ANDROID_NAME;

        return [
            this.getMemory(requirements, incompatible),
            this.getSystem(osName, requirements, incompatible),
            this.getProcessor(incompatible),
        ];
    }

    private getGigabytesLabel(gigabytes: number, incompatible: TranslationFunctions['incompatible']): string {
        const size = DecimalLabel.format(gigabytes, this.localization.getLocale(), 1);

        return incompatible.gigabytes({ size });
    }

    private getMemory(
        requirements: PlatformMinimum,
        incompatible: TranslationFunctions['incompatible'],
    ): DeviceRequirement {
        const minBytes = requirements.minRamGigabytes * DeviceRequirementPresenter.BYTES_PER_GIGABYTE;
        const totalMemory = Device.totalMemory;
        const isMet = totalMemory == null || totalMemory >= minBytes;
        const actual =
            totalMemory == null
                ? incompatible.unknown()
                : this.getGigabytesLabel(totalMemory / DeviceRequirementPresenter.BYTES_PER_GIGABYTE, incompatible);

        return new DeviceRequirement(
            incompatible.memory(),
            incompatible.requiredValue({
                value: this.getGigabytesLabel(requirements.minRamGigabytes, incompatible),
            }),
            actual,
            isMet,
        );
    }

    private getProcessor(incompatible: TranslationFunctions['incompatible']): DeviceRequirement {
        const architectures = Device.supportedCpuArchitectures ?? [];
        const isMet =
            architectures.length === 0 ||
            architectures.some((architecture) => DeviceRequirementPresenter.SIXTY_FOUR_BIT_PATTERN.test(architecture));
        const actual = architectures.length === 0 ? incompatible.unknown() : architectures.join(', ');

        return new DeviceRequirement(incompatible.processor(),
            incompatible.requiredValue({ value: incompatible.processorRequired() }),
            actual, isMet);
    }

    private getSystem(
        osName: string,
        requirements: PlatformMinimum,
        incompatible: TranslationFunctions['incompatible'],
    ): DeviceRequirement {
        const osVersion = (Device.osVersion ?? '').trim();
        const minimum = semver.coerce(requirements.minSemver);
        const actualVersion = semver.coerce(osVersion);
        const isMet = minimum !== null && actualVersion !== null && semver.gte(actualVersion, minimum);
        const versionLabel = minimum === null ? requirements.minSemver : `${minimum.major}.${minimum.minor}`;
        const actual = osVersion.length === 0 ? incompatible.unknown() : `${osName} ${osVersion}`;

        return new DeviceRequirement(
            incompatible.system(),
            incompatible.requiredValue({ value: incompatible.systemRequired({ os: osName, version: versionLabel }) }),
            actual,
            isMet,
        );
    }
}

Container.register(DeviceRequirementPresenter, () => new DeviceRequirementPresenter(Container.get(Localization)));
