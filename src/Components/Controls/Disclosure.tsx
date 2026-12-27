import { ChevronDown, ChevronUp, type LucideIcon } from 'lucide-react-native';
import type React from 'react';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from '../Primitives/Text';
import { PaperInk } from '@/theme/PaperInk';

interface Props {
    title: string;
    body: string;
    icon?: LucideIcon;
    isInitiallyOpen?: boolean;
}

/** Expandable text block (used for the on-demand mini summary). Open state is pure view state. */
export function Disclosure({ title, body, icon: Icon, isInitiallyOpen = false }: Props): React.JSX.Element {
    const [isOpen, setIsOpen] = useState(isInitiallyOpen);
    const Chevron = isOpen ? ChevronUp : ChevronDown;

    return (
        <View style={STYLES.root}>
            <Pressable
                onPress={() => setIsOpen(!isOpen)}
                accessibilityRole="button"
                accessibilityState={{ expanded: isOpen }}
                style={STYLES.header}
            >
                {Icon ? <Icon size={16} color={PaperInk.ACCENT} strokeWidth={2.2} /> : null}
                <Text style={STYLES.title}>{title}</Text>
                <Chevron size={16} color={PaperInk.CHEVRON} strokeWidth={2.4} />
            </Pressable>
            {isOpen ? <Text style={STYLES.body}>{body}</Text> : null}
        </View>
    );
}

const STYLES = StyleSheet.create({
    body: { fontSize: 15, lineHeight: 21, color: PaperInk.TEXT_READING },
    header: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 32 },
    root: { gap: 6 },
    title: { flex: 1, fontSize: 15, fontWeight: '600', color: PaperInk.TEXT },
});
