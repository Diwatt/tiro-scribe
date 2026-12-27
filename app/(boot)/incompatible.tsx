/**
 * Device incompatible route – renders DeviceIncompatibleScreen with the real device criteria.
 */

import type React from 'react';
import { Container } from '@/Core/Container';
import { DeviceIncompatibleScreen } from '@/Screen/DeviceIncompatibleScreen';
import { DeviceRequirementReader } from '@/Service';

export default function IncompatibleScreen(): React.JSX.Element {
    const requirements = Container.get(DeviceRequirementReader).read();

    return <DeviceIncompatibleScreen requirements={requirements} />;
}
