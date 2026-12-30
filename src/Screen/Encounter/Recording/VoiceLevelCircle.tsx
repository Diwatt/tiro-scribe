import type React from 'react';
import { useEffect } from 'react';
import { AppState } from 'react-native';
import Animated, {
    cancelAnimation,
    useAnimatedProps,
    useReducedMotion,
    useSharedValue,
    withSpring,
    withTiming,
} from 'react-native-reanimated';
import Svg, { Circle } from 'react-native-svg';
import type { Event } from '@/Core/Event';
import { useLocalization } from '@/Localization';
import type { VoiceLevelView } from '@/ViewModel/Encounter/Recording/Value/VoiceLevelView';
import { VoiceLevel } from '@/ViewModel/Encounter/Recording/Value/VoiceLevel';
import { VoiceLevelGeometry } from '@/ViewModel/Encounter/Recording/Value/VoiceLevelGeometry';
import { VoiceLevelMotion } from '@/ViewModel/Encounter/Recording/Value/VoiceLevelMotion';
import { VoiceLevelScaleRing } from './VoiceLevelScaleRing';

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

interface Props {
    reading: VoiceLevelView;
    voiceMotion?: Event<number> | null;
    initialMotionRatio?: number;
}

/** The voice disc and its three-level scale, centered on the timer. */
export function VoiceLevelCircle({ reading, voiceMotion = null, initialMotionRatio = 0 }: Props): React.JSX.Element {
    const { LL } = useLocalization();
    const isReducedMotion = useReducedMotion();
    const discRadius = useSharedValue(VoiceLevelMotion.getTargetRadius(initialMotionRatio, isReducedMotion));
    const weakOpacity = useSharedValue(reading.level === VoiceLevel.Weak ? 1 : 0);
    const idealOpacity = useSharedValue(reading.level === VoiceLevel.Ideal ? 1 : 0);
    const strongOpacity = useSharedValue(reading.level === VoiceLevel.Strong ? 1 : 0);
    const discProps = useAnimatedProps(() => ({ r: discRadius.value }));
    const center = VoiceLevelGeometry.CENTER;

    useEffect(() => {
        weakOpacity.value = withTiming(reading.level === VoiceLevel.Weak ? 1 : 0, { duration: 500 });
        idealOpacity.value = withTiming(reading.level === VoiceLevel.Ideal ? 1 : 0, { duration: 500 });
        strongOpacity.value = withTiming(reading.level === VoiceLevel.Strong ? 1 : 0, { duration: 500 });
        if (reading.level === VoiceLevel.Paused || reading.level === VoiceLevel.Unavailable) {
            discRadius.value = withSpring(VoiceLevelGeometry.REST_RADIUS, VoiceLevelMotion.getSpringConfig(false));
        }
    }, [reading.level, weakOpacity, idealOpacity, strongOpacity, discRadius]);

    useEffect(() => {
        if (isReducedMotion) {
            discRadius.value = VoiceLevelGeometry.REST_RADIUS;
        }
    }, [isReducedMotion, discRadius]);

    useEffect(() => {
        if (voiceMotion === null || isReducedMotion) {
            return undefined;
        }
        let isActive = AppState.currentState === 'active';
        const appStateSubscription = AppState.addEventListener('change', (state) => {
            isActive = state === 'active';
            if (!isActive) {
                cancelAnimation(discRadius);
            }
        });
        const unsubscribe = voiceMotion.subscribe((ratio) => {
            if (!isActive) {
                return;
            }
            const targetRadius = VoiceLevelMotion.getTargetRadius(ratio, false);
            const isRising = targetRadius >= discRadius.value;
            discRadius.value = withSpring(targetRadius, VoiceLevelMotion.getSpringConfig(isRising));
        });

        return () => {
            unsubscribe();
            appStateSubscription.remove();
        };
    }, [voiceMotion, isReducedMotion, discRadius]);

    return (
        <Svg
            width="100%"
            height="100%"
            viewBox={`0 0 ${VoiceLevelGeometry.VIEW_SIZE} ${VoiceLevelGeometry.VIEW_SIZE}`}
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
        >
            <AnimatedCircle
                cx={center}
                cy={center}
                fill={reading.color}
                fillOpacity={VoiceLevelGeometry.DISC_OPACITY}
                animatedProps={discProps}
            />
            <VoiceLevelScaleRing
                level={VoiceLevel.Weak}
                radius={VoiceLevelGeometry.WEAK_RADIUS}
                label={LL.recording.scaleWeak()}
                isActive={reading.level === VoiceLevel.Weak}
                opacity={weakOpacity}
            />
            <VoiceLevelScaleRing
                level={VoiceLevel.Ideal}
                radius={VoiceLevelGeometry.IDEAL_RADIUS}
                label={LL.recording.scaleIdeal()}
                isActive={reading.level === VoiceLevel.Ideal}
                opacity={idealOpacity}
            />
            <VoiceLevelScaleRing
                level={VoiceLevel.Strong}
                radius={VoiceLevelGeometry.STRONG_RADIUS}
                label={LL.recording.scaleStrong()}
                isActive={reading.level === VoiceLevel.Strong}
                opacity={strongOpacity}
            />
        </Svg>
    );
}
