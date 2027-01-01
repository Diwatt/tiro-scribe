import type React from 'react';
import { StyleSheet, View } from 'react-native';
import { GroupedList, LargeTitle, ListRow, NavigationBar, Panel, ScreenFrame, SectionLabel, Text } from '@/Components';
import { useLocalization } from '@/Localization';
import type { StoredModelView } from '@/ViewModel/ModelCatalog/Value/StoredModelView';
import type { StorageShare } from '@/ViewModel/Settings/Value/StorageShare';
import { PaperInk } from '@/theme/PaperInk';

interface Props {
    totalLabel: string;
    shares: ReadonlyArray<StorageShare>;
    models: ReadonlyArray<StoredModelView>;
    onBack?: () => void;
}

/** Storage usage bar and installed on-device models. */
export function StorageScreen(props: Props): React.JSX.Element {
    const { LL } = useLocalization();

    return (
        <ScreenFrame>
            <NavigationBar backLabel={LL.settingsHome.title()} onBack={props.onBack} />
            <LargeTitle title={LL.settingsHome.storage()} />
            <Panel style={STYLES.usage}>
                <View style={STYLES.total}>
                    <Text style={STYLES.totalValue}>{props.totalLabel}</Text>
                    <Text style={STYLES.muted}>{LL.storagePage.used()}</Text>
                </View>
                <View style={STYLES.bar}>
                    {props.shares.map((share) => (
                        <View key={share.label} style={{ flex: share.megabytes, backgroundColor: share.color }} />
                    ))}
                </View>
                <View style={STYLES.legendList}>
                    {props.shares.map((share) => (
                        <View key={share.label} style={STYLES.legend}>
                            <View style={[STYLES.swatch, { backgroundColor: share.color }]} />
                            <Text style={STYLES.legendLabel}>{share.label}</Text>
                            <Text style={STYLES.legendSize}>{share.size}</Text>
                        </View>
                    ))}
                </View>
            </Panel>
            {props.models.length === 0 ? null : (
                <View style={STYLES.section}>
                    <SectionLabel label={LL.storagePage.installed()} />
                    <GroupedList>
                        {props.models.map((model) => (
                            <ListRow key={model.title} title={model.title} detail={model.detail} value={model.value} />
                        ))}
                    </GroupedList>
                </View>
            )}
        </ScreenFrame>
    );
}

const STYLES = StyleSheet.create({
    bar: { flexDirection: 'row', height: 10, borderRadius: 5, overflow: 'hidden', gap: 2 },
    legend: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    legendLabel: { flex: 1, fontSize: 14, color: PaperInk.TEXT },
    legendList: { gap: 6 },
    legendSize: { fontSize: 14, color: PaperInk.TEXT_MUTED },
    muted: { fontSize: 13, color: PaperInk.TEXT_MUTED },
    section: { gap: 8 },
    swatch: { width: 10, height: 10, borderRadius: 3 },
    total: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
    totalValue: { fontSize: 26, fontWeight: '700', color: PaperInk.TEXT },
    usage: { gap: 12 },
});
