import type React from 'react';
import Svg, { Circle } from 'react-native-svg';
import { PaperInk } from '@/theme/PaperInk';

interface Props {
    percent: number;
}

/** Circular progress of the running transcription, on the progress tile. */
export function ProgressRing({ percent }: Props): React.JSX.Element {
    const size = 44;
    const radius = 18;
    const stroke = 5;
    const circumference = 2 * Math.PI * radius;
    const ratio = Math.min(1, Math.max(0, percent / 100));

    return (
        <Svg width={size} height={size} accessibilityElementsHidden importantForAccessibility="no">
            <Circle
                cx={size / 2}
                cy={size / 2}
                r={radius}
                fill="none"
                stroke={PaperInk.WHITE}
                strokeOpacity={0.7}
                strokeWidth={stroke}
            />
            <Circle
                cx={size / 2}
                cy={size / 2}
                r={radius}
                fill="none"
                stroke={PaperInk.PROGRESS}
                strokeWidth={stroke}
                strokeLinecap="round"
                strokeDasharray={`${circumference * ratio} ${circumference}`}
                transform={`rotate(-90 ${size / 2} ${size / 2})`}
            />
        </Svg>
    );
}
