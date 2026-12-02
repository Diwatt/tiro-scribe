import { Wifi } from 'lucide-react-native';
import type React from 'react';
import { StyleSheet, View } from 'react-native';
import { Panel, PillButton, ProgressBar, Text } from '@/Components/Kit';
import { useLocalization } from '@/Localization';
import type { ModelDownload } from '@/Screen/Display';
import { PaperInk } from '@/theme/PaperInk';
import { OnboardingStepFrame } from './OnboardingStepFrame';

interface Props {
    step: number;
    total: number;
    downloads: ReadonlyArray<ModelDownload>;
    onEnter?: () => void;
}

/** Onboarding models step: one progress bar per on-device model; the app is usable meanwhile. */
export function ModelsStepScreen({ step, total, downloads, onEnter }: Props): React.JSX.Element {
    const { LL } = useLocalization();

    return (
        <OnboardingStepFrame
            step={step}
            total={total}
            gap={18}
            overline={LL.models.step({ current: step })}
            title={LL.models.title()}
            subtitle={LL.models.subtitle()}
            footer={
                <View style={STYLES.footer}>
                    <PillButton label={LL.models.enter()} onPress={onEnter} />
                    <Text style={STYLES.background}>{LL.models.background()}</Text>
                </View>
            }
        >
            <Panel isPadded={false}>
                {downloads.map((download, index) => (
                    <View key={download.name} style={[STYLES.model, index < downloads.length - 1 && STYLES.modelLine]}>
                        <View style={STYLES.head}>
                            <View style={STYLES.texts}>
                                <Text style={STYLES.name}>{download.name}</Text>
                                <Text style={STYLES.detail}>{download.detail}</Text>
                            </View>
                            {download.isComplete() ? (
                                <Text style={[STYLES.status, STYLES.statusReady]}>{LL.models.ready()}</Text>
                            ) : download.progress <= 0 ? (
                                <Text style={[STYLES.status, STYLES.statusWaiting]}>{LL.models.waiting()}</Text>
                            ) : (
                                <Text style={[STYLES.status, STYLES.percent]}>{Math.round(download.progress * 100)} %</Text>
                            )}
                        </View>
                        <ProgressBar progress={download.progress} height={4} track={PaperInk.LINE} label={download.name} />
                    </View>
                ))}
            </Panel>
            <View style={STYLES.wifi}>
                <Wifi size={16} color={PaperInk.TEXT_MUTED} strokeWidth={2.2} />
                <Text style={STYLES.wifiText}>{LL.models.wifi()}</Text>
            </View>
        </OnboardingStepFrame>
    );
}

const STYLES = StyleSheet.create({
    background: { fontSize: 13, lineHeight: 18, color: PaperInk.TEXT_MUTED, textAlign: 'center' },
    detail: { fontSize: 13, color: PaperInk.TEXT_MUTED },
    footer: { gap: 8 },
    head: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    model: { gap: 10, paddingHorizontal: 16, paddingVertical: 14 },
    modelLine: { borderBottomWidth: 1, borderBottomColor: PaperInk.LINE },
    name: { fontSize: 16, fontWeight: '600', color: PaperInk.TEXT },
    percent: { color: PaperInk.TEXT, fontVariant: ['tabular-nums'] },
    status: { fontSize: 14, fontWeight: '600' },
    statusReady: { color: PaperInk.PROGRESS },
    statusWaiting: { color: PaperInk.TEXT_MUTED },
    texts: { flex: 1, gap: 2 },
    wifi: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 4 },
    wifiText: { flex: 1, fontSize: 14, color: PaperInk.TEXT_MUTED },
});
