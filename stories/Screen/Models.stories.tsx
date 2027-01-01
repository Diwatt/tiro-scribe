import type { Meta, StoryObj } from '@storybook/react-native';
import { ModelGroupKey } from '@/ViewModel/ModelCatalog/Value/ModelGroupKey';
import { CatalogModelView, CatalogModelState } from '@/ViewModel/ModelCatalog/Value/CatalogModelView';
import { ModelCatalogScreen } from '../../src/Screen/ModelCatalogScreen';

const meta: Meta<typeof ModelCatalogScreen> = {
    title: 'Screen/Models',
    component: ModelCatalogScreen,
};

export default meta;
type Story = StoryObj<typeof ModelCatalogScreen>;

const PENDING_ROWS = [
    new CatalogModelView(ModelGroupKey.VoiceDetection, 'Voice detection', '', CatalogModelState.Pending, 'Waiting', 0, ''),
    new CatalogModelView(ModelGroupKey.VoiceRecognition, 'Voice recognition', '', CatalogModelState.Pending, 'Waiting', 0, ''),
    new CatalogModelView(ModelGroupKey.Transcription, 'Transcription', '', CatalogModelState.Pending, 'Waiting', 0, ''),
    new CatalogModelView(ModelGroupKey.Summary, 'Mini-summary', '', CatalogModelState.Pending, 'Waiting', 0, ''),
];

const DOWNLOADING_ROWS = [
    new CatalogModelView(
        ModelGroupKey.VoiceDetection,
        'Voice detection',
        'silero-vad-v6.3 · crepe-tiny',
        CatalogModelState.Ready,
        'Ready',
        1,
        '92 MB',
    ),
    new CatalogModelView(
        ModelGroupKey.VoiceRecognition,
        'Voice recognition',
        'voxceleb-campp-250f-pte',
        CatalogModelState.Ready,
        'Ready',
        1,
        '280 MB',
    ),
    new CatalogModelView(
        ModelGroupKey.Transcription,
        'Transcription',
        'parakeet-ultra-int8',
        CatalogModelState.Downloading,
        '64 %',
        0.64,
        '2.1 GB',
    ),
    new CatalogModelView(ModelGroupKey.Summary, 'Mini-summary', 'gemma-4-e2b', CatalogModelState.Pending, 'Waiting', 0, '3.2 GB'),
];

const READY_ROWS = [
    new CatalogModelView(ModelGroupKey.VoiceDetection, 'Voice detection', 'silero-vad-v6.3 · crepe-tiny', CatalogModelState.Ready, 'Ready', 1, '92 MB'),
    new CatalogModelView(ModelGroupKey.VoiceRecognition, 'Voice recognition', 'voxceleb-campp-250f-pte', CatalogModelState.Ready, 'Ready', 1, '280 MB'),
    new CatalogModelView(ModelGroupKey.Transcription, 'Transcription', 'parakeet-ultra-int8', CatalogModelState.Ready, 'Ready', 1, '2.1 GB'),
    new CatalogModelView(ModelGroupKey.Summary, 'Mini-summary', 'gemma-4-e2b', CatalogModelState.Ready, 'Ready', 1, '3.2 GB'),
];

const FAILED_ROWS = [
    new CatalogModelView(ModelGroupKey.VoiceDetection, 'Voice detection', 'silero-vad-v6.3 · crepe-tiny', CatalogModelState.Ready, 'Ready', 1, '92 MB'),
    new CatalogModelView(ModelGroupKey.VoiceRecognition, 'Voice recognition', 'voxceleb-campp-250f-pte', CatalogModelState.Ready, 'Ready', 1, '280 MB'),
    new CatalogModelView(ModelGroupKey.Transcription, 'Transcription', 'parakeet-ultra-int8', CatalogModelState.Failed, 'Failed', 0.12, '2.1 GB'),
    new CatalogModelView(ModelGroupKey.Summary, 'Mini-summary', 'gemma-4-e2b', CatalogModelState.Failed, 'Failed', 0, '3.2 GB'),
];

export const Pending: Story = {
    render: () => <ModelCatalogScreen rows={PENDING_ROWS} wifiLabel={null} />,
};

export const Downloading: Story = {
    render: () => (
        <ModelCatalogScreen rows={DOWNLOADING_ROWS} wifiLabel="On Wi-Fi · 412 MB of 680 MB" />
    ),
};

export const Ready: Story = {
    render: () => <ModelCatalogScreen rows={READY_ROWS} wifiLabel="On Wi-Fi · 680 MB of 680 MB" />,
};

export const Failed: Story = {
    render: () => (
        <ModelCatalogScreen
            rows={FAILED_ROWS}
            wifiLabel="On Wi-Fi · 412 MB of 680 MB"
            onRetry={() => {}}
        />
    ),
};

export const LoadFailed: Story = {
    render: () => (
        <ModelCatalogScreen
            rows={PENDING_ROWS}
            wifiLabel={null}
            error="The models could not be loaded. Check the connection and try again."
            onRetryAll={() => {}}
        />
    ),
};
