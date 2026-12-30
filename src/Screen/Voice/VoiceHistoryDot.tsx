import type React from 'react';
import { Circle } from 'react-native-svg';
import type { VoiceHistoryPointView } from '@/ViewModel/Voice/History/Value/VoiceHistoryPointView';
import { PaperInk } from '@/theme/PaperInk';

interface Props {
    point: VoiceHistoryPointView;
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
                    stroke={PaperInk.LINE_STRONG}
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
                fill={point.isOutOfHabit ? PaperInk.OCHRE : PaperInk.LINE_STRONG}
            />
            {point.isCurrentEncounter ? (
                <Circle cx={centerX} cy={centerY} r={11} fill="none" stroke={PaperInk.INK} strokeWidth={1.4} />
            ) : null}
        </>
    );
}
