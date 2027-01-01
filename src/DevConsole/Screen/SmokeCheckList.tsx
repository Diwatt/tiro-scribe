import { Circle, CircleCheck, CircleX, LoaderCircle } from 'lucide-react-native';
import type React from 'react';
import { StyleSheet, View } from 'react-native';
import { Tag, Text } from '@/Components';
import { PaperInk } from '@/theme/PaperInk';
import { ToneColor } from '@/theme/ToneColor';
import { TypeScale } from '@/theme/TypeScale';
import { type SmokeCheck, SmokeCheckStatus } from '../Value/SmokeCheck';
import { SmokeCheckTone } from './SmokeCheckTone';

interface Props {
    readonly verdict: SmokeCheckStatus;
    readonly checks: readonly SmokeCheck[];
}

/** Verdict tag followed by one row per smoke check: only the status icon and tag carry the tone. */
export function SmokeCheckList({ verdict, checks }: Props): React.JSX.Element {
    return (
        <>
            <Tag label={`Verdict: ${verdict.toUpperCase()}`} tone={SmokeCheckTone.getTone(verdict)} />
            <View style={STYLES.checkList}>
                {checks.map((check) => (
                    <SmokeCheckEntry key={check.id} check={check} />
                ))}
            </View>
        </>
    );
}

interface SmokeCheckEntryProps {
    readonly check: SmokeCheck;
}

function SmokeCheckEntry({ check }: SmokeCheckEntryProps): React.JSX.Element {
    const tone = SmokeCheckTone.getTone(check.status);
    const getStatusIcon = (status: SmokeCheckStatus): typeof Circle => {
        switch (status) {
            case SmokeCheckStatus.Running:
                return LoaderCircle;
            case SmokeCheckStatus.Passed:
                return CircleCheck;
            case SmokeCheckStatus.Failed:
                return CircleX;
            default:
                return Circle;
        }
    };
    const StatusIcon = getStatusIcon(check.status);

    return (
        <View style={STYLES.checkRow}>
            <StatusIcon color={ToneColor.of(tone).foreground} size={18} strokeWidth={2.2} />
            <View style={STYLES.checkContent}>
                <View style={STYLES.checkHeader}>
                    <Text style={STYLES.checkLabel}>{check.label}</Text>
                    <Tag label={check.status.toUpperCase()} tone={tone} />
                </View>
                {check.summary.length > 0 && <Text style={STYLES.summary}>{check.summary}</Text>}
                {check.failureReason != null && (
                    <Text style={[STYLES.summary, STYLES.failure]}>{check.failureReason}</Text>
                )}
            </View>
        </View>
    );
}

const STYLES = StyleSheet.create({
    checkContent: { flex: 1, gap: 2 },
    checkHeader: { alignItems: 'center', flexDirection: 'row', gap: 8, justifyContent: 'space-between' },
    checkLabel: { color: PaperInk.TEXT, flex: 1, fontSize: 15, fontWeight: '500' },
    checkList: { gap: 12 },
    checkRow: { flexDirection: 'row', gap: 10 },
    failure: { color: PaperInk.DANGER_INK },
    summary: { ...TypeScale.CAPTION },
});
