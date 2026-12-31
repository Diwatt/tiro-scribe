import type { Meta, StoryObj } from '@storybook/react-native';
import { SettingsLayout } from '../../src/Screen/Settings/SettingsLayout';

const meta: Meta<typeof SettingsLayout> = {
    title: 'Screen/Settings',
    component: SettingsLayout,
};

export default meta;
type Story = StoryObj<typeof SettingsLayout>;

export const Home: Story = {
    render: () => (
        <SettingsLayout
            initials="CM"
            profileDetail="French · practice@example.org"
            securityValue="Face ID"
            storageValue="1.2 GB"
            processingValue="While charging"
            version="0.1"
        />
    ),
};
