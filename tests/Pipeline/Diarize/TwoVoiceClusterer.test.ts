import { readFileSync } from 'node:fs';
import path from 'node:path';
import { TiroDsp, TiroDspUnavailableException } from 'tiro-dsp';
import { PipelineException } from '@/Exception';
import { VoiceprintVector } from '../../../src/Pipeline/Diarize/Value/VoiceprintVector';
import { TwoVoiceClusterer } from '../../../src/Pipeline/Diarize/TwoVoiceClusterer';

interface GeneratorSpec {
    seed: number;
    multiplier: number;
    modulus: number;
}

interface GoldenCase {
    name: string;
    nbVectors: number;
    dimension: number;
    sides: string;
}

const GOLDEN_PATH = path.join(
    __dirname,
    '../../..',
    'modules/tiro-dsp/rust/tests/fixtures/two_voice_clusterer_golden.json',
);

const generateVectors = (generator: GeneratorSpec, nbVectors: number, dimension: number): number[][] => {
    let state = generator.seed;
    const vectors: number[][] = [];
    for (let vectorIndex = 0; vectorIndex < nbVectors; vectorIndex += 1) {
        const vector = new Array<number>(dimension);
        for (let dimensionIndex = 0; dimensionIndex < dimension; dimensionIndex += 1) {
            state = (state * generator.multiplier) % generator.modulus;
            const random = (state / (generator.modulus - 1)) * 2 - 1;
            vector[dimensionIndex] =
                dimensionIndex === 0 ? random * 0.2 + (vectorIndex % 2 === 0 ? 1 : -1) : random * 0.2;
        }
        vectors.push(vector);
    }

    return vectors;
};

const voiceprintsOf = (vectors: readonly (readonly number[])[]): VoiceprintVector[] =>
    vectors.map((vector) => VoiceprintVector.fromValues(vector));

const forceTypeScriptReference = (): jest.SpyInstance => {
    return jest.spyOn(TiroDsp.prototype, 'splitVoiceprintsInTwoVoices').mockImplementation(() => {
        throw new TiroDspUnavailableException('TiroDsp native module is unavailable');
    });
};

describe('TwoVoiceClusterer', () => {
    afterEach(() => {
        jest.restoreAllMocks();
    });

    it('returns an empty side list for no vector and one side per vector below three', () => {
        forceTypeScriptReference();

        expect(TwoVoiceClusterer.getClusterSides([])).toEqual([]);
        expect(TwoVoiceClusterer.getClusterSides(voiceprintsOf([[1, 0]]))).toEqual([0]);
        expect(TwoVoiceClusterer.getClusterSides(voiceprintsOf([[1, 0], [0, 1]]))).toEqual([0, 1]);
    });

    it('splits three vectors with the lexicographic tie-breaking of the reference', () => {
        forceTypeScriptReference();

        expect(
            TwoVoiceClusterer.getClusterSides(
                voiceprintsOf([
                    [0, 0],
                    [1, 0],
                    [0, 1],
                ]),
            ),
        ).toEqual([0, 0, 1]);
    });

    it('breaks identical-vector ties in a stable order', () => {
        forceTypeScriptReference();

        expect(
            TwoVoiceClusterer.getClusterSides(
                voiceprintsOf([
                    [1, 0],
                    [1, 0],
                    [1, 0],
                ]),
            ),
        ).toEqual([0, 0, 1]);
        expect(
            TwoVoiceClusterer.getClusterSides(
                voiceprintsOf([
                    [1, 0],
                    [1, 0],
                    [1, 0],
                    [1, 0],
                ]),
            ),
        ).toEqual([0, 0, 0, 1]);
    });

    it('matches the shared golden labels through the TypeScript reference', () => {
        forceTypeScriptReference();
        const fixture = JSON.parse(readFileSync(GOLDEN_PATH, 'utf8')) as {
            generator: GeneratorSpec;
            cases: GoldenCase[];
        };

        for (const goldenCase of fixture.cases) {
            const vectors = generateVectors(fixture.generator, goldenCase.nbVectors, goldenCase.dimension);
            const expected = Array.from(goldenCase.sides).map((side) => Number.parseInt(side, 10));

            expect(TwoVoiceClusterer.getClusterSides(voiceprintsOf(vectors))).toEqual(expected);
        }
    });

    it('delegates to TiroDsp with row-major double vectors', () => {
        const clusterSpy = jest
            .spyOn(TiroDsp.prototype, 'splitVoiceprintsInTwoVoices')
            .mockReturnValue(new Uint8Array([1, 0, 1]));
        const vectors = [
            [1, 0, 0],
            [0, 1, 0],
            [0, 0, 1],
        ];

        const sides = TwoVoiceClusterer.getClusterSides(voiceprintsOf(vectors));

        expect(clusterSpy).toHaveBeenCalledTimes(1);
        const [flattened, dimension] = clusterSpy.mock.calls[0];
        expect(dimension).toBe(3);
        expect(Array.from(flattened as Float64Array)).toEqual([1, 0, 0, 0, 1, 0, 0, 0, 1]);
        expect(sides).toEqual([1, 0, 1]);
    });

    it('propagates a native clusterer failure that is not a missing module', () => {
        jest.spyOn(TiroDsp.prototype, 'splitVoiceprintsInTwoVoices').mockImplementation(() => {
            throw new PipelineException('native clustering failed');
        });

        expect(() =>
            TwoVoiceClusterer.getClusterSides(
                voiceprintsOf([
                    [1, 0],
                    [0, 1],
                    [1, 0],
                ]),
            ),
        ).toThrow(PipelineException);
    });

    it('rejects mismatched vector dimensions before calling the native clusterer', () => {
        const clusterSpy = jest.spyOn(TiroDsp.prototype, 'splitVoiceprintsInTwoVoices');

        expect(() =>
            TwoVoiceClusterer.getClusterSides(
                voiceprintsOf([
                    [1, 0],
                    [0, 1],
                    [1],
                ]),
            ),
        ).toThrow(PipelineException);
        expect(clusterSpy).not.toHaveBeenCalled();
    });
});
