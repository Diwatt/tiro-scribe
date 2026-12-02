import type React from 'react';
import Toast, { BaseToast, ErrorToast } from 'react-native-toast-message';
import { PaperInk } from '@/theme/PaperInk';
import { Typeface } from '@/theme/Typeface';

const TOAST_BORDER_LEFT_WIDTH = 5;
const TOAST_CONTENT_PADDING_HORIZONTAL = 15;
const TOAST_TEXT1_FONT_SIZE = 15;
const TOAST_TEXT2_FONT_SIZE = 13;

export function AppToast(): React.JSX.Element {
    const successBg = PaperInk.PROGRESS;
    const errorBg = PaperInk.DANGER;
    const surface = PaperInk.CARD;
    const roundness = 12;

    const toastConfig = {
        success: (props: Parameters<typeof BaseToast>[0]) => (
            <BaseToast
                {...props}
                style={{
                    borderLeftColor: successBg,
                    borderLeftWidth: TOAST_BORDER_LEFT_WIDTH,
                    backgroundColor: surface,
                    borderRadius: roundness,
                }}
                contentContainerStyle={{ paddingHorizontal: TOAST_CONTENT_PADDING_HORIZONTAL }}
                text1Style={Typeface.resolve({
                    fontSize: TOAST_TEXT1_FONT_SIZE,
                    fontWeight: '600',
                    color: PaperInk.TEXT,
                })}
                text2Style={Typeface.resolve({
                    fontSize: TOAST_TEXT2_FONT_SIZE,
                    color: PaperInk.TEXT_MUTED,
                })}
            />
        ),
        error: (props: Parameters<typeof ErrorToast>[0]) => (
            <ErrorToast
                {...props}
                style={{
                    borderLeftColor: errorBg,
                    borderLeftWidth: TOAST_BORDER_LEFT_WIDTH,
                    backgroundColor: surface,
                    borderRadius: roundness,
                }}
                contentContainerStyle={{ paddingHorizontal: TOAST_CONTENT_PADDING_HORIZONTAL }}
                text1Style={Typeface.resolve({
                    fontSize: TOAST_TEXT1_FONT_SIZE,
                    fontWeight: '600',
                    color: PaperInk.TEXT,
                })}
                text2Style={Typeface.resolve({
                    fontSize: TOAST_TEXT2_FONT_SIZE,
                    color: PaperInk.TEXT_MUTED,
                })}
            />
        ),
    };

    return <Toast config={toastConfig} />;
}
