import type React from 'react';
import { ButtonKind, PillButton } from '@/Components';
import { useLocalization } from '@/Localization';

interface Props {
    chosenName: string | null;
    pseudonym: string;
    isBusy: boolean;
    onUseName?: () => void;
    onKeepPseudonym?: () => void;
}

/** Explicit validation: nothing is written before one of the two buttons. */
export function NamingFooter(props: Props): React.JSX.Element {
    const { LL } = useLocalization();

    return (
        <>
            <PillButton
                label={
                    props.chosenName === null
                        ? LL.voiceIdentification.useAny()
                        : LL.voiceIdentification.useName({ name: props.chosenName })
                }
                height={48}
                onPress={props.onUseName}
                isDisabled={props.chosenName === null || props.isBusy}
            />
            <PillButton
                label={LL.voiceIdentification.keep({ name: props.pseudonym })}
                kind={ButtonKind.Outline}
                height={48}
                onPress={props.onKeepPseudonym}
                isDisabled={props.isBusy}
            />
        </>
    );
}
