import type { Meta, StoryObj } from '@storybook/react-native';
import { PatientListScreen } from '../../src/Screen/Patient/PatientListScreen';
import { StoryFixture } from '../Fixture/StoryFixture';

const meta: Meta<typeof PatientListScreen> = {
    title: 'Screen/Patient',
    component: PatientListScreen,
};

export default meta;
type Story = StoryObj<typeof PatientListScreen>;

export const List: Story = { render: () => <PatientListScreen patients={StoryFixture.PATIENTS} /> };

export const ListEmpty: Story = { render: () => <PatientListScreen patients={[]} /> };
