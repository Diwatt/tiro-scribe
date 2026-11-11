import type React from 'react';
import Svg, { G, Path } from 'react-native-svg';
import { PaperInk } from '@/theme/PaperInk';
import { TiroMarkShape } from './TiroMarkShape';

interface Props {
    size: number;
    ink?: string;
    fill?: string;
    ground?: string;
}

/** The Tiro feather, "sticker" style: thick outline, light body, the voice traced under its nib. */
export function TiroMark({
    size,
    ink = PaperInk.BRAND_INK,
    fill = PaperInk.WHITE,
    ground = PaperInk.BRAND_GROUND,
}: Props): React.JSX.Element {
    return (
        <Svg width={size} height={size} viewBox={TiroMarkShape.VIEW_BOX} accessibilityElementsHidden>
            <G transform={TiroMarkShape.transform()}>
                <Path
                    d={TiroMarkShape.QUILL}
                    fill={ink}
                    stroke={ink}
                    strokeWidth={TiroMarkShape.strokeWidth(0.99, size)}
                    strokeLinejoin="round"
                />
                <Path
                    d={TiroMarkShape.BODY}
                    fill={fill}
                    stroke={ink}
                    strokeWidth={TiroMarkShape.strokeWidth(2.48, size)}
                    strokeLinejoin="round"
                />
                {TiroMarkShape.NOTCHES.map((notch) => (
                    <Path key={notch} d={notch} fill={ground} />
                ))}
            </G>
            {TiroMarkShape.BARS.map((bar) => (
                <Path
                    key={bar}
                    d={bar}
                    fill="none"
                    stroke={ink}
                    strokeWidth={TiroMarkShape.barWidth(size)}
                    strokeLinecap="round"
                />
            ))}
            {TiroMarkShape.DOTS.map((dot) => (
                <Path key={dot} d={dot} fill={ink} />
            ))}
        </Svg>
    );
}
