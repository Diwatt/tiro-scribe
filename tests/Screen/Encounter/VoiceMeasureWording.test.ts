import type { TranslationFunctions } from '@/Localization';
import { VoiceMeasureWording } from '@/Screen/Encounter/VoiceMeasureWording';
import { VoiceMeasureGroup, VoiceMeasureKind } from '@/Screen/Display/VoiceMeasure';

const LL = new Proxy(
    {},
    { get: (_, namespace) => new Proxy({}, { get: (__, key) => () => `${String(namespace)}.${String(key)}` }) },
) as TranslationFunctions;

describe('VoiceMeasureWording', () => {
    it.each(Object.values(VoiceMeasureGroup))('names the %s group', (group) => {
        expect(VoiceMeasureWording.groupName(LL, group)).toMatch(/^encounterScreen\.group/);
    });

    it.each(Object.values(VoiceMeasureKind))('names the %s measure', (kind) => {
        expect(VoiceMeasureWording.measureName(LL, kind)).toMatch(/^encounterScreen\./);
    });

    it.each(Object.values(VoiceMeasureKind))('gives a unit to the %s measure', (kind) => {
        expect(VoiceMeasureWording.unit(LL, kind)).toMatch(/^encounterScreen\.unit/);
    });
});
