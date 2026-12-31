import dayjs from 'dayjs';
import { Localization } from '@/Localization';
import { AnswerSample } from '@/ViewModel/PatientSearch/Synthesis/AnswerSample';
import { Basis } from '@/ViewModel/PatientSearch/Synthesis/Value/Basis';
import { BasisKind } from '@/ViewModel/PatientSearch/Synthesis/Value/BasisKind';
import { BasisSource } from '@/ViewModel/PatientSearch/Synthesis/Value/BasisSource';

const localization = new Localization();
const sample = new AnswerSample(localization);
const source = new BasisSource('enc-1', dayjs(), null);

describe('AnswerSample', () => {
    it('ties each sentence to an existing source and never claims a real fact', () => {
        const sentences = sample.write(new Basis(BasisKind.Summaries, '', [source, source, source]));

        expect(sentences.map((sentence) => sentence.sourceNumber)).toEqual([1, 2]);
        expect(sentences[0]?.text).toBe(localization.getLL().synthesis.sampleSentence());
    });

    it('writes nothing without a source', () => {
        expect(sample.write(new Basis(BasisKind.Summaries, '', []))).toEqual([]);
    });
});
