import type { Meta, StoryObj } from '@storybook/react-native';
import { PatientListLayout } from '../../src/Screen/Patient/PatientListLayout';
import { StoryFixture } from '../Fixture/StoryFixture';

const meta: Meta<typeof PatientListLayout> = {
    title: 'Screen/Patient',
    component: PatientListLayout,
};

export default meta;
type Story = StoryObj<typeof PatientListLayout>;

export const List: Story = { render: () => <PatientListLayout patients={StoryFixture.PATIENTS} /> };

export const ListEmpty: Story = { render: () => <PatientListLayout patients={[]} /> };
