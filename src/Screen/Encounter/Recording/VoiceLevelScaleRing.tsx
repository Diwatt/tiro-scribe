import type React from 'react';
import type { SharedValue } from 'react-native-reanimated';
import Animated, { useAnimatedProps } from 'react-native-reanimated';
import { Circle, Text as SvgText } from 'react-native-svg';
import { PaperInk } from '@/theme/PaperInk';
import { type VoiceLevel } from '@/ViewModel/Encounter/Recording/Value/VoiceLevel';
import { VoiceLevelGeometry } from '@/ViewModel/Encounter/Recording/Value/VoiceLevelGeometry';
import { VoiceLevelPalette } from '@/ViewModel/Encounter/Recording/Value/VoiceLevelPalette';

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

interface Props {
    level: VoiceLevel;
    radius: number;
    label: string;
    isActive: boolean;
    opacity: SharedValue<number>;
}

/** One fixed dotted scale circle with its active solid counterpart and its label. */
export function VoiceLevelScaleRing({ level, radius, label, isActive, opacity }: Props): React.JSX.Element {
    const activeProps = useAnimatedProps(() => ({ opacity: opacity.value }));
    const center = VoiceLevelGeometry.CENTER;

    return (
        <>
            <Circle
                cx={center}
                cy={center}
                r={radius}
                fill="none"
                stroke={PaperInk.VOICE_DASH}
                strokeOpacity={VoiceLevelGeometry.DASH_OPACITY}
                strokeWidth={VoiceLevelGeometry.DASH_STROKE_WIDTH}
                strokeDasharray={VoiceLevelGeometry.DASH_PATTERN}
                strokeLinecap="round"
            />
            <AnimatedCircle
                cx={center}
                cy={center}
                r={radius}
                fill="none"
                stroke={VoiceLevelPalette.getColor(level)}
                strokeWidth={VoiceLevelGeometry.ACTIVE_STROKE_WIDTH}
                animatedProps={activeProps}
            />
            <SvgText
                x={center}
                y={center - radius - VoiceLevelGeometry.LABEL_GAP}
                fill={isActive ? PaperInk.WHITE : PaperInk.VOICE_SCALE_LABEL}
                fontSize={VoiceLevelGeometry.LABEL_FONT_SIZE}
                fontWeight={isActive ? '600' : '400'}
                textAnchor="middle"
            >
                {label}
            </SvgText>
        </>
    );
}
