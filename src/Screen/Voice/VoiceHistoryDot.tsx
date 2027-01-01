import type React from 'react';
import { Circle } from 'react-native-svg';
import type { PointView } from '@/ViewModel/Voice/History/Value/PointView';
import { PointTone } from '@/ViewModel/Voice/History/Value/PointTone';
import { PaperInk } from '@/theme/PaperInk';

interface Props {
    point: PointView;
    centerX: number;
    centerY: number;
}

/** One dot of the voice history: usual grey, ink when to confirm, ochre out of habit, dashed when set aside, ringed on the current encounter. */
export function VoiceHistoryDot({ point, centerX, centerY }: Props): React.JSX.Element | null {
    if (point.value === null && point.tone !== PointTone.Excluded) {
        return null;
    }
    if (point.tone === PointTone.Excluded) {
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

    const quietColor = point.tone === PointTone.Different ? PaperInk.INK : PaperInk.VOICE_EARLIER;

    return (
        <>
            <Circle
                cx={centerX}
                cy={centerY}
                r={7}
                fill={point.tone === PointTone.Changed ? PaperInk.OCHRE : quietColor}
            />
            {point.isCurrentEncounter ? (
                <Circle cx={centerX} cy={centerY} r={11} fill="none" stroke={PaperInk.INK} strokeWidth={1.4} />
            ) : null}
        </>
    );
}
