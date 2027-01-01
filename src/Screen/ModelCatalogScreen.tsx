import { CircleAlert, Wifi } from 'lucide-react-native';
import type React from 'react';
import { StyleSheet, View } from 'react-native';
import {
    ButtonKind,
    LargeTitle,
    NavigationBar,
    Notice,
    Panel,
    PillButton,
    ProgressBar,
    ScreenFrame,
    Text,
} from '@/Components';
import { useLocalization } from '@/Localization';
import { PaperInk } from '@/theme/PaperInk';
import { Tone } from '@/theme/Tone';
import type { ModelGroupKey } from '@/ViewModel/ModelCatalog/Value/ModelGroupKey';
import { type CatalogModelView, CatalogModelState } from '@/ViewModel/ModelCatalog/Value/CatalogModelView';

interface Props {
    rows: readonly CatalogModelView[];
    wifiLabel: string | null;
    error?: string | null;
    onRetry?: (key: ModelGroupKey) => void;
    onRetryAll?: () => void;
    onBack?: () => void;
}

/** Models page: one progress row per capability group, real sizes, retry on failure. */
export function ModelCatalogScreen({ rows, wifiLabel, error = null, onRetry, onRetryAll, onBack }: Props): React.JSX.Element {
    const { LL } = useLocalization();

    return (
        <ScreenFrame>
            <NavigationBar backLabel={LL.homeScreen.title()} onBack={onBack} />
            <LargeTitle title={LL.models.title()} subtitle={LL.models.subtitle()} />
            <Panel isPadded={false}>
                {rows.map((row, index) => (
                    <View key={row.key} style={[STYLES.model, index < rows.length - 1 && STYLES.modelLine]}>
                        <View style={STYLES.head}>
                            <View style={STYLES.texts}>
                                <Text style={STYLES.name}>{row.title}</Text>
                                {row.detail ? <Text style={STYLES.detail}>{row.detail}</Text> : null}
                            </View>
                            <Text style={[STYLES.status, STYLES[row.state]]}>{row.stateLabel}</Text>
                        </View>
                        <ProgressBar
                            progress={row.progress}
                            height={4}
                            track={PaperInk.LINE}
                            color={row.state === CatalogModelState.Failed ? PaperInk.DANGER : PaperInk.PROGRESS}
                            label={row.title}
                        />
                        {row.isFailed() && onRetry !== undefined ? (
                            <PillButton
                                label={LL.models.retry()}
                                kind={ButtonKind.Outline}
                                isCompact
                                onPress={() => onRetry(row.key)}
                            />
                        ) : null}
                    </View>
                ))}
            </Panel>
            {error !== null ? <Notice text={error} icon={CircleAlert} tone={Tone.Danger} /> : null}
            {error !== null && onRetryAll !== undefined ? (
                <PillButton label={LL.models.retry()} kind={ButtonKind.Outline} onPress={onRetryAll} />
            ) : null}
            {wifiLabel !== null ? (
                <View style={STYLES.wifi}>
                    <Wifi size={16} color={PaperInk.TEXT_MUTED} strokeWidth={2.2} />
                    <Text style={STYLES.wifiText}>{wifiLabel}</Text>
                </View>
            ) : null}
            <Text style={STYLES.recordNote}>{LL.models.recordNote()}</Text>
        </ScreenFrame>
    );
}

const STYLES = StyleSheet.create({
    [CatalogModelState.Downloading]: { color: PaperInk.TEXT, fontVariant: ['tabular-nums'] },
    [CatalogModelState.Failed]: { color: PaperInk.DANGER_INK },
    [CatalogModelState.Pending]: { color: PaperInk.TEXT_MUTED },
    [CatalogModelState.Ready]: { color: PaperInk.PROGRESS },
    detail: { fontSize: 13, color: PaperInk.TEXT_MUTED },
    head: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    model: { gap: 10, paddingHorizontal: 16, paddingVertical: 14 },
    modelLine: { borderBottomWidth: 1, borderBottomColor: PaperInk.LINE },
    name: { fontSize: 16, fontWeight: '600', color: PaperInk.TEXT },
    recordNote: { paddingHorizontal: 4, fontSize: 14, lineHeight: 20, color: PaperInk.TEXT_MUTED },
    status: { fontSize: 14, fontWeight: '600' },
    texts: { flex: 1, gap: 2 },
    wifi: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 4 },
    wifiText: { flex: 1, fontSize: 14, color: PaperInk.TEXT_MUTED },
});
