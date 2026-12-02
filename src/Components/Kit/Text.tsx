import type React from 'react';
import { Text as NativeText, StyleSheet, type TextProps } from 'react-native';
import { Typeface } from '@/theme/Typeface';

/** Drop-in for React Native's Text that renders in IBM Plex, picking the family from the style's weight. */
export function Text({ style, ...props }: TextProps): React.JSX.Element {
    return <NativeText {...props} style={Typeface.resolve(StyleSheet.flatten(style) ?? undefined)} />;
}
