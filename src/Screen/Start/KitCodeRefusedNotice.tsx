import { CircleAlert } from 'lucide-react-native';
import type React from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from '@/Components';
import { Tone } from '@/theme/Tone';
import { ToneColor } from '@/theme/ToneColor';

interface Props {
    title: string;
    body: string;
}

/** Danger notice explaining that the kit code does not open this vault. */
export function KitCodeRefusedNotice({ title, body }: Props): React.JSX.Element {
    const color = ToneColor.of(Tone.Danger);

    return (
        <View style={[STYLES.notice, { backgroundColor: color.background }]}>
            <CircleAlert size={18} color={color.foreground} strokeWidth={2.2} />
            <View style={STYLES.noticeTexts}>
                <Text style={[STYLES.noticeTitle, { color: color.foreground }]}>{title}</Text>
                <Text style={[STYLES.noticeBody, { color: color.foreground }]}>{body}</Text>
            </View>
        </View>
    );
}

const STYLES = StyleSheet.create({
    notice: { flexDirection: 'row', gap: 12, padding: 14, borderRadius: 18 },
    noticeBody: { fontSize: 14, lineHeight: 20 },
    noticeTexts: { flex: 1, gap: 2 },
    noticeTitle: { fontSize: 15, fontWeight: '600' },
});
