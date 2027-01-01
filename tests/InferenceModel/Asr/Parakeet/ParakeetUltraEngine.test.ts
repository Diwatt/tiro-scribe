import type { TiroDsp } from 'tiro-dsp';
import { AsrMelInput, AsrTimedText, AsrTurnResult } from 'tiro-dsp';
import { AsrException } from '@/Exception';
import {
    AsrEngineIdentity,
    AsrEngineProfile,
    AsrTranscriptionRequest,
    ParakeetModel,
    ParakeetUltraEngine,
    ProgramLocation,
} from '@/InferenceModel/Asr';
import { PcmSampleConverter } from '@/Math';
import { ParakeetTestAssets } from '../../../helpers/ParakeetTestAssets';
import { ParakeetTestBackend, ParakeetTestEmission } from '../../../helpers/ParakeetTestBackend';

const IDENTITY = new AsrEngineIdentity('parakeet-ultra-int8', '8da8w');

class FakeDsp {
    public melValues: Float32Array = new Float32Array(
        ParakeetTestBackend.MEL_FRAMES * ParakeetTestBackend.MEL_BINS,
    ).fill(0.5);
    public numFrames = ParakeetTestBackend.MEL_FRAMES;
    public numMelBins = ParakeetTestBackend.MEL_BINS;
    public realFrames = 80;
    public lastPcm16Bytes: Uint8Array | null = null;
    public turns: readonly AsrTimedText[] = [];
    public readonly buildAsrTurns = jest.fn(
        (tokenPieces: readonly string[], frameIndexes: readonly number[]) =>
            new AsrTurnResult([], this.turns),
    );

    public async computeAsrMelInput(pcm16Bytes: Uint8Array): Promise<AsrMelInput> {
        this.lastPcm16Bytes = pcm16Bytes;

        return new AsrMelInput(this.melValues, this.numFrames, this.numMelBins, this.realFrames);
    }

    public asDsp(): TiroDsp {
        return this as unknown as TiroDsp;
    }
}

class EngineFixture {
    public readonly backend = new ParakeetTestBackend();
    public readonly dsp = new FakeDsp();

    public makeEngine(): ParakeetUltraEngine {
        const setting = ParakeetTestAssets.setting();

        return new ParakeetUltraEngine(
            new ParakeetModel(this.backend),
            setting,
            ParakeetTestAssets.tokenizer(),
            this.dsp.asDsp(),
            new PcmSampleConverter(),
            IDENTITY,
            new ProgramLocation('/bundle/encoder.pte', '/bundle/decoder.pte', '/bundle/joint.pte'),
        );
    }
}

describe(ParakeetUltraEngine, () => {
    it('exposes the Parakeet-ultra profile and the runtime thread count', async () => {
        const fixture = new EngineFixture();
        fixture.backend.runtimeThreadCount = 6;
        const engine = fixture.makeEngine();

        await engine.initialize();
        const profile = engine.getProfile();

        expect(profile.identity).toBe(IDENTITY);
        expect(profile.profile.maxAudioMs).toBe(AsrEngineProfile.PARAKEET_ULTRA.maxAudioMs);
        expect(profile.profile.maxWindowMs).toBe(27_500);
        expect(profile.profile.tailMarginMs).toBe(500);
        expect(profile.profile.estimatedRamBytes).toBe(1_300_000_000);
        expect(profile.profile.modelVersion).toBe('parakeet-ultra-int8@8da8w');
        expect(profile.profile.segmentPlanVersion).toBe('segment-plan@v4-parakeet-ultra');
        expect(profile.hasTimestamps).toBe(true);
        expect(profile.runtimeThreadCount).toBe(6);
    });

    it('refuses a second initialize', async () => {
        const fixture = new EngineFixture();
        const engine = fixture.makeEngine();
        await engine.initialize();

        await expect(engine.initialize()).rejects.toThrow(AsrException);
    });

    it('refuses to transcribe before initialize', async () => {
        const engine = new EngineFixture().makeEngine();

        await expect(
            engine.transcribe(new Float32Array(16_000), new AsrTranscriptionRequest('fr')),
        ).rejects.toThrow(AsrException);
    });

    it('transcribes a segment through the mel extractor, the TDT loop and the native turn builder', async () => {
        const fixture = new EngineFixture();
        fixture.backend.emissions = [
            new ParakeetTestEmission(ParakeetTestAssets.PIECE_BONJOUR, 0),
            new ParakeetTestEmission(ParakeetTestAssets.PIECE_LE, 0),
        ];
        fixture.dsp.turns = [new AsrTimedText('Bonjour le.', 0, 800)];
        const engine = fixture.makeEngine();
        await engine.initialize();

        const transcription = await engine.transcribe(new Float32Array(16_000), new AsrTranscriptionRequest('fr'));

        expect(fixture.dsp.lastPcm16Bytes?.length).toBe(32_000);
        expect(fixture.backend.lastEncoderInput?.[0]).toBe(0.5);
        expect(fixture.dsp.buildAsrTurns).toHaveBeenCalledWith(
            ['▁bonjour', '▁le'],
            [0, 0],
        );
        expect(transcription.segments).toHaveLength(1);
        expect(transcription.segments[0]).toMatchObject({
            startMs: 0,
            endMs: 800,
            text: 'Bonjour le.',
            confidence: 1,
        });
        expect(transcription.languageTag).toBe('fr');
        expect(transcription.tokenIds).toEqual([
            ParakeetTestAssets.PIECE_BONJOUR,
            ParakeetTestAssets.PIECE_LE,
        ]);
        expect(transcription.report.nbEncodes).toBe(1);
        expect(transcription.report.generation.nbDecodeSteps).toBe(fixture.backend.nbJointCalls);
        expect(transcription.report.generation.nbGeneratedTokens).toBe(2);
        expect(transcription.report.generation.nbSpecialTokens).toBe(0);
        expect(transcription.report.generation.isTruncated).toBe(false);
        expect(transcription.report.generation.nbLoopBreaks).toBe(0);
        expect(transcription.report.generation.loopBreakMs).toBeNull();
        expect(transcription.report.encodeMs).toBeGreaterThanOrEqual(0);
        expect(transcription.report.decodeMs).toBeGreaterThanOrEqual(0);
        expect(transcription.report.wallMs).toBeGreaterThanOrEqual(0);
    });

    it('counts the non-text tokens of the generated stream as special', async () => {
        const fixture = new EngineFixture();
        fixture.backend.emissions = [
            new ParakeetTestEmission(ParakeetTestAssets.PIECE_SPECIAL_UNK, 1),
            new ParakeetTestEmission(ParakeetTestAssets.PIECE_BONJOUR, 1),
        ];
        const engine = fixture.makeEngine();
        await engine.initialize();

        const transcription = await engine.transcribe(new Float32Array(16_000), new AsrTranscriptionRequest('fr'));

        expect(transcription.tokenIds).toEqual([
            ParakeetTestAssets.PIECE_SPECIAL_UNK,
            ParakeetTestAssets.PIECE_BONJOUR,
        ]);
        expect(transcription.report.generation.nbSpecialTokens).toBe(1);
    });

    it('answers an empty transcription on empty audio without touching the dsp', async () => {
        const fixture = new EngineFixture();
        const engine = fixture.makeEngine();
        await engine.initialize();

        const transcription = await engine.transcribe(new Float32Array(0), new AsrTranscriptionRequest('fr'));

        expect(transcription.segments).toEqual([]);
        expect(transcription.tokenIds).toEqual([]);
        expect(transcription.report.nbEncodes).toBe(0);
        expect(transcription.report.wallMs).toBeGreaterThanOrEqual(0);
        expect(fixture.dsp.lastPcm16Bytes).toBeNull();
    });

    it('refuses audio longer than the 28 s encoder envelope', async () => {
        const fixture = new EngineFixture();
        const engine = fixture.makeEngine();
        await engine.initialize();

        await expect(
            engine.transcribe(new Float32Array(448_001), new AsrTranscriptionRequest('fr')),
        ).rejects.toThrow(AsrException);
        await expect(
            engine.transcribe(new Float32Array(448_001), new AsrTranscriptionRequest('fr')),
        ).rejects.toThrow(/accepts at most 28000 ms/);
    });

    it('refuses a non-finite sample', async () => {
        const fixture = new EngineFixture();
        const engine = fixture.makeEngine();
        await engine.initialize();
        const audio = new Float32Array(16_000);
        audio[0] = Number.NaN;

        await expect(engine.transcribe(audio, new AsrTranscriptionRequest('fr'))).rejects.toThrow(
            /float samples within \[-1, 1\]/,
        );
    });

    it('refuses a sample outside [-1, 1]', async () => {
        const fixture = new EngineFixture();
        const engine = fixture.makeEngine();
        await engine.initialize();
        const audio = new Float32Array(16_000);
        audio[0] = 1.5;

        await expect(engine.transcribe(audio, new AsrTranscriptionRequest('fr'))).rejects.toThrow(
            /float samples within \[-1, 1\]/,
        );
    });

    it('refuses a mel input with the wrong frame count', async () => {
        const fixture = new EngineFixture();
        fixture.dsp.numFrames = 1000;
        const engine = fixture.makeEngine();
        await engine.initialize();

        await expect(
            engine.transcribe(new Float32Array(16_000), new AsrTranscriptionRequest('fr')),
        ).rejects.toThrow(/expects a 2800x128 mel input, got 1000x128/);
    });

    it('refuses a mel input with the wrong band count', async () => {
        const fixture = new EngineFixture();
        fixture.dsp.numMelBins = 64;
        const engine = fixture.makeEngine();
        await engine.initialize();

        await expect(
            engine.transcribe(new Float32Array(16_000), new AsrTranscriptionRequest('fr')),
        ).rejects.toThrow(/expects a 2800x128 mel input, got 2800x64/);
    });

    it('releases the three programs on dispose and can be initialized again', async () => {
        const fixture = new EngineFixture();
        const engine = fixture.makeEngine();
        await engine.initialize();
        expect(await engine.isReady()).toBe(true);

        await engine.dispose();
        await engine.dispose();

        expect(await engine.isReady()).toBe(false);
        expect(fixture.backend.nbDisposedPrograms).toBe(3);
        await expect(
            engine.transcribe(new Float32Array(16_000), new AsrTranscriptionRequest('fr')),
        ).rejects.toThrow(/not initialized/);
        await engine.initialize();
        expect(await engine.isReady()).toBe(true);
    });
});
