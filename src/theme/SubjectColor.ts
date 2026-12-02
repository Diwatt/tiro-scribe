import type { TextStyle } from 'react-native';

/** Soft pastel identity of a subject: the same subject always gets the same color, everywhere in the app. */
export class SubjectColor {
    public static readonly PALETTE: ReadonlyArray<SubjectColor> = [
        new SubjectColor('#F2DFE6', '#7E3A55'),
        new SubjectColor('#F3E3D3', '#7A4A22'),
        new SubjectColor('#DAEBEC', '#2D5E63'),
        new SubjectColor('#EADFEA', '#664064'),
    ];

    private constructor(
        public readonly background: string,
        public readonly foreground: string,
    ) {}

    public static of(subjectKey: string): SubjectColor {
        let hash = 0;
        for (const character of subjectKey) {
            hash = (hash * 31 + (character.codePointAt(0) ?? 0)) % SubjectColor.PALETTE.length;
        }

        return SubjectColor.PALETTE[hash];
    }

    public getAvatarStyle(): TextStyle {
        return { backgroundColor: this.background, color: this.foreground };
    }
}
