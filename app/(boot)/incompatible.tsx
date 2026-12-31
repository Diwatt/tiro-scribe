/**
 * Device incompatible route – renders DeviceIncompatibleScreen with the real device criteria.
 */

import type React from 'react';
import { Container } from '@/Core/Container';
import { DeviceIncompatibleScreen } from '@/Screen/DeviceIncompatibleScreen';
// ast-grep-ignore: screen-has-no-wording — boot gate route: the vault is not open yet, no State exists to hold the view
import { DeviceRequirementPresenter } from '@/ViewModel/Start/DeviceRequirementPresenter';

export default function IncompatibleScreen(): React.JSX.Element {
    const requirements = Container.get(DeviceRequirementPresenter).read();

    return <DeviceIncompatibleScreen requirements={requirements} />;
}
