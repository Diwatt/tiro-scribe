import type { Meta, StoryObj } from '@storybook/react-native';
import type React from 'react';
import { ExportSheet } from '../../src/Screen/Encounter/Export/ExportSheet';
import { PreEncounterSheet } from '../../src/Screen/Encounter/Recording/PreEncounterSheet';
import { ExportFormat } from '../../src/ViewModel/Encounter/Export/Value/ExportRequest';
import { PatientSelectorView } from '../../src/ViewModel/Encounter/Recording/Value/PatientSelectorView';
import { StoryFixture } from '../Fixture/StoryFixture';

const NO_SELECTOR = new PatientSelectorView(false, [], '');

const meta: Meta<typeof ExportSheet> = {
    title: 'Screen/Sheets',
    component: ExportSheet,
};

export default meta;
type Story = StoryObj<typeof ExportSheet>;

export const ExportDefault: Story = {
    render: () => (
        <ExportSheet
            format={ExportFormat.Pdf}
            isTranscriptAvailable
            isSummaryAvailable
            hasTranscript
            hasSummary
            hasMetadata={false}
        />
    ),
};

export const ExportText: Story = {
    render: () => (
        <ExportSheet
            format={ExportFormat.Text}
            isTranscriptAvailable
            isSummaryAvailable
            hasTranscript
            hasSummary
            hasMetadata={false}
        />
    ),
};

export const ExportNothingChecked: Story = {
    render: () => (
        <ExportSheet
            format={ExportFormat.Pdf}
            isTranscriptAvailable
            isSummaryAvailable
            hasTranscript={false}
            hasSummary={false}
            hasMetadata={false}
        />
    ),
};

export const ExportSummaryUnavailable: Story = {
    render: () => (
        <ExportSheet
            format={ExportFormat.Pdf}
            isTranscriptAvailable
            isSummaryAvailable={false}
            hasTranscript
            hasSummary={false}
            hasMetadata={false}
        />
    ),
};

export const ExportBusy: Story = {
    render: () => (
        <ExportSheet
            format={ExportFormat.Pdf}
            isTranscriptAvailable
            isSummaryAvailable
            hasTranscript
            hasSummary
            hasMetadata={false}
            isBusy
        />
    ),
};

export const ExportError: Story = {
    render: () => (
        <ExportSheet
            format={ExportFormat.Pdf}
            isTranscriptAvailable
            isSummaryAvailable
            hasTranscript
            hasSummary
            hasMetadata={false}
            error="Sharing is not available on this device."
        />
    ),
};

export const PreEncounterAuto: Story = {
    render: () => (
        <PreEncounterSheet
            isManual={false}
            hasPatients
            checks={['Battery 64 %', '41 GB free']}
            selector={NO_SELECTOR}
        />
    ),
};

export const PreEncounterManual: Story = {
    render: () => (
        <PreEncounterSheet
            isManual
            hasPatients
            patient={StoryFixture.PATIENTS[0]}
            lastSummary={StoryFixture.SUMMARY}
            checks={['Battery 64 %', '41 GB free']}
            selector={NO_SELECTOR}
        />
    ),
};

export const PreEncounterNoPatients: Story = {
    render: () => (
        <PreEncounterSheet
            isManual={false}
            hasPatients={false}
            checks={['Battery 64 %', '41 GB free']}
            selector={NO_SELECTOR}
        />
    ),
};

export const PreEncounterSelector: Story = {
    render: () => (
        <PreEncounterSheet
            isManual={false}
            hasPatients
            checks={[]}
            selector={new PatientSelectorView(true, StoryFixture.PATIENTS, '')}
        />
    ),
};
