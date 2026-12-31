import type { TextStyle } from 'react-native';

/** Soft pastel identity of a subject: the same subject always gets the same color, everywhere in the app. */
export class PatientColor {
    public static readonly PALETTE: ReadonlyArray<PatientColor> = [
        new PatientColor('#F2DFE6', '#7E3A55'),
        new PatientColor('#F3E3D3', '#7A4A22'),
        new PatientColor('#DAEBEC', '#2D5E63'),
        new PatientColor('#EADFEA', '#664064'),
    ];

    private constructor(
        public readonly background: string,
        public readonly foreground: string,
    ) {}

    public static of(patientKey: string): PatientColor {
        let hash = 0;
        for (const character of patientKey) {
            hash = (hash * 31 + (character.codePointAt(0) ?? 0)) % PatientColor.PALETTE.length;
        }

        return PatientColor.PALETTE[hash];
    }

    public getAvatarStyle(): TextStyle {
        return { backgroundColor: this.background, color: this.foreground };
    }
}
