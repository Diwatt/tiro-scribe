import type React from 'react';
import { Circle } from 'react-native-svg';
import type { PointView } from '@/ViewModel/Voice/History/Value/PointView';
import { PaperInk } from '@/theme/PaperInk';

interface Props {
    point: PointView;
    centerX: number;
    centerY: number;
}

/** One dot of the voice history: usual grey, ochre out of habit, dashed when set aside, ringed on the current encounter. */
export function VoiceHistoryDot({ point, centerX, centerY }: Props): React.JSX.Element | null {
    if (point.value === null && !point.isExcluded) {
        return null;
    }
    if (point.isExcluded) {
        return (
            <>
                <Circle
                    cx={centerX}
                    cy={centerY}
                    r={6}
                    fill={PaperInk.PAPER}
                    stroke={PaperInk.CHEVRON_SOFT}
                    strokeWidth={1.6}
                    strokeDasharray="3 3"
                />
                {point.isCurrentEncounter ? (
                    <Circle cx={centerX} cy={centerY} r={11} fill="none" stroke={PaperInk.INK} strokeWidth={1.4} />
                ) : null}
            </>
        );
    }

    return (
        <>
            <Circle
                cx={centerX}
                cy={centerY}
                r={7}
                fill={point.isOutOfHabit ? PaperInk.OCHRE : PaperInk.VOICE_EARLIER}
            />
            {point.isCurrentEncounter ? (
                <Circle cx={centerX} cy={centerY} r={11} fill="none" stroke={PaperInk.INK} strokeWidth={1.4} />
            ) : null}
        </>
    );
}
