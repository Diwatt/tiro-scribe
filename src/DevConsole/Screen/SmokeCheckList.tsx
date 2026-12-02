import type React from 'react';
import { StyleSheet, View } from 'react-native';
import { Tag, Text } from '@/Components/Kit';
import { ToneColor } from '@/theme/ToneColor';
import { TypeScale } from '@/theme/TypeScale';
import type { SmokeCheck, SmokeCheckStatus } from '../Data/SmokeCheck';
import { SmokeCheckTone } from './SmokeCheckTone';

interface Props {
    readonly verdict: SmokeCheckStatus;
    readonly checks: readonly SmokeCheck[];
}

/** Verdict tag followed by one toned line per smoke check. */
export function SmokeCheckList({ verdict, checks }: Props): React.JSX.Element {
    return (
        <>
            <Tag label={`Verdict: ${verdict.toUpperCase()}`} tone={SmokeCheckTone.of(verdict)} />
            <View style={STYLES.checkList}>
                {checks.map((check) => (
                    <Text
                        key={check.id}
                        style={[STYLES.check, { color: ToneColor.of(SmokeCheckTone.of(check.status)).foreground }]}
                    >
                        {`${check.status.toUpperCase()} · ${check.label}${check.summary.length > 0 ? ` — ${check.summary}` : ''}${check.failureReason != null ? ` — ${check.failureReason}` : ''}`}
                    </Text>
                ))}
            </View>
        </>
    );
}

const STYLES = StyleSheet.create({
    check: { ...TypeScale.FOOTNOTE, fontVariant: ['tabular-nums'] },
    checkList: { gap: 4 },
});
