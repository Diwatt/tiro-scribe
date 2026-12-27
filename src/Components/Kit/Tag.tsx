import type { LucideIcon } from 'lucide-react-native';
import type React from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from './Text';
import { Tone } from '@/theme/Tone';
import { ToneColor } from '@/theme/ToneColor';

/** Size variant of a tag: the default chip, or the roomier one used in sheets. */
export enum TagSize {
    Default = 'default',
    Large = 'large',
}

interface Props {
    label: string;
    tone?: Tone;
    icon?: LucideIcon;
    size?: TagSize;
}

/** Small rounded label: status badge, encounter counter, chip. */
export function Tag({ label, tone = Tone.Neutral, icon: Icon, size = TagSize.Default }: Props): React.JSX.Element {
    const color = ToneColor.of(tone);
    const isLarge = size === TagSize.Large;

    return (
        <View style={[STYLES.tag, isLarge && STYLES.tagLarge, { backgroundColor: color.background }]}>
            {Icon ? <Icon size={isLarge ? 14 : 12} color={color.foreground} strokeWidth={2.6} /> : null}
            <Text style={[STYLES.label, isLarge && STYLES.labelLarge, { color: color.foreground }]}>{label}</Text>
        </View>
    );
}

const STYLES = StyleSheet.create({
    label: { fontSize: 12, fontWeight: '600' },
    labelLarge: { fontSize: 13 },
    tag: {
        alignSelf: 'flex-start',
        flexDirection: 'row',
        alignItems: 'center',
        gap: 5,
        paddingHorizontal: 8,
        paddingVertical: 3,
        borderRadius: 8,
    },
    tagLarge: { gap: 6, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 14 },
});
