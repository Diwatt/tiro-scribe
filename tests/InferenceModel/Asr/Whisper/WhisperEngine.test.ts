import { AsrException } from '@/Exception';
import { TiroDsp } from 'tiro-dsp';
import type { AppLogger } from '@/Core/AppLogger';
import {
    AsrEngineIdentity,
    AsrInputNormalizer,
    AsrTranscriptionRequest,
    AsrWaveformPreparer,
    EncoderStateLocation,
    TokenRuleSetting,
    WhisperEngine,
    WhisperModel,
    WhisperModelSetting,
    WhisperTokenDecoder,
    TailLoopGuard,
    WhisperTranscriber,
} from '@/InferenceModel/Asr';
import { WhisperTestBackend } from '../../../helpers/WhisperTestBackend';

const EOS_TOKEN = 50257;

const VOCAB: Record<string, number> = {
    '<pad>': 0,
    // byte-level BPE: the GPT-2 byte alphabet encodes a leading space as 'Ġ'
    'Ġpremiere': 300,
    'Ġphrase': 301,
    'Ġfin': 400,
    // enough distinct ids for a long non-repeating tail (the compression loop
    // guard stays silent when at least 24 of the last 32 tokens are distinct)
    ...Array.from({ length: 26 }, (_, index) => [`Ġfiller${index}`, 500 + index] as const).reduce(
        (entries, [token, id]) => ({ ...entries, [token]: id }),
        {} as Record<string, number>,
    ),
};
const ADDED_TOKENS: Record<string, number> = { '<|0.00|>': 50365 };

const makeModelSettings = (): WhisperModelSetting =>
    new WhisperModelSetting(
        new TokenRuleSetting(EOS_TOKEN, 50364, 50365, 50, [], [220, EOS_TOKEN]),
        50258,
        { fr: 50265 },
        50360,
    );

const ENCODER_STATE_LOCATION = new EncoderStateLocation(
    '/tmp/whisper-turbo-encode.pte',
    '/tmp/whisper-turbo-state.pte',
);

const IDENTITY = new AsrEngineIdentity('whisper-large-v3-turbo-int8', '3.4');

const makeLogger = (): AppLogger =>
    ({ debug: jest.fn(), error: jest.fn(), info: jest.fn(), warn: jest.fn() }) as unknown as AppLogger;

const makeWaveformPreparer = (logger: AppLogger): AsrWaveformPreparer =>
    new AsrWaveformPreparer(new AsrInputNormalizer(), new TiroDsp(), logger);

const makeEngine = async (backend: WhisperTestBackend): Promise<WhisperEngine> => {
    const logger = makeLogger();
    const engine = new WhisperEngine(
        new WhisperModel(backend),
        WhisperTokenDecoder.fromAssets(VOCAB, ADDED_TOKENS),
        makeModelSettings(),
        IDENTITY,
        ENCODER_STATE_LOCATION,
        makeWaveformPreparer(logger),
        logger,
    );
    await engine.initialize();

    return engine;
};

describe(WhisperEngine, () => {
    it('exposes the profile of its deployed bundle', async () => {
        const engine = await makeEngine(new WhisperTestBackend());

        const profile = engine.getProfile();

        expect(profile.identity).toBe(IDENTITY);
        expect(profile.profile.maxAudioMs).toBe(30_000);
        expect(profile.hasTimestamps).toBe(true);
    });

    it('pads the handed audio up to the frozen segment and imposes the language', async () => {
        const backend = new WhisperTestBackend();
        backend.tokensToEmit = [0, 0, 50365, 300, 301, 50415, 50417, 400, EOS_TOKEN];
        const engine = await makeEngine(backend);

        const transcription = await engine.transcribe(
            new Float32Array(16_000), // one second of audio, the engine pads the rest
            new AsrTranscriptionRequest('fr'),
        );

        expect(transcription.segments).toHaveLength(2);
        expect(transcription.segments[0]).toMatchObject({ startMs: 0, endMs: 1000, text: ' premiere phrase' });
        // the segment confidence is the model's own token probability
        expect(transcription.segments[0].confidence).toBeGreaterThan(0.5);
        expect(transcription.segments[0].confidence).toBeLessThan(1);
        expect(transcription.languageTag).toBe('fr');
        expect(transcription.report.nbEncodes).toBe(1);
        expect(transcription.report.generation.nbDecodeSteps).toBe(9);
        expect(transcription.report.generation.nbGeneratedTokens).toBe(7);
        expect(transcription.report.generation.isTruncated).toBe(false);
        expect(transcription.report.generation.nbLoopBreaks).toBe(0);
        expect(transcription.report.generation.loopBreakMs).toBeNull();
        expect(transcription.report.encodeMs).toBeGreaterThanOrEqual(0);
        expect(transcription.report.decodeMs).toBeGreaterThanOrEqual(0);
        expect(transcription.report.wallMs).toBeGreaterThanOrEqual(0);
        expect(transcription.tokenIds).toEqual([50365, 300, 301, 50415, 50417, 400, EOS_TOKEN]);
    });

    it('reports a run ended by the memory cap as truncated', async () => {
        const backend = new WhisperTestBackend();
        const fillerTail = Array.from({ length: 253 }, (_, index) => 500 + (index % 26));
        backend.tokensToEmit = [0, 0, 50365, ...fillerTail];
        const engine = await makeEngine(backend);

        const transcription = await engine.transcribe(new Float32Array(0), new AsrTranscriptionRequest('fr'));

        expect(transcription.report.generation.isTruncated).toBe(true);
        expect(transcription.report.generation.nbLoopBreaks).toBe(0);
        expect(transcription.report.generation.loopBreakMs).toBeNull();
        expect(transcription.report.generation.nbGeneratedTokens).toBe(253);
        expect(transcription.tokenIds).toHaveLength(253);
    });

    it('cuts a stuck loop and reports its segment position', async () => {
        const backend = new WhisperTestBackend();
        backend.tokensToEmit = [0, 0, 50365, 300, 301, 50415, 50415, ...new Array<number>(40).fill(300)];
        const engine = await makeEngine(backend);

        const transcription = await engine.transcribe(new Float32Array(0), new AsrTranscriptionRequest('fr'));

        expect(transcription.report.generation.nbLoopBreaks).toBe(1);
        expect(transcription.report.generation.loopBreakMs).toBe(1000);
        expect(transcription.report.generation.isTruncated).toBe(true);
        // the loop copies leave the token stream: one occurrence of the
        // pattern stays, the kept stream is what the segments decode from
        // (the lone timestamp repeated once is HF's own monotonicity rule)
        expect(transcription.tokenIds).toEqual([50365, 300, 301, 50415, 50415, 300]);
        expect(transcription.segments).toHaveLength(2);
        expect(transcription.segments[1]).toMatchObject({
            startMs: 1000,
            text: ' premiere',
        });
        expect(transcription.segments[1].confidence).toBe(TailLoopGuard.LOOP_BREAK_CONFIDENCE);
    });

    it('rejects audio longer than the 30 s segment', async () => {
        const engine = await makeEngine(new WhisperTestBackend());

        await expect(engine.transcribe(new Float32Array(480_001), new AsrTranscriptionRequest('fr'))).rejects.toThrow(
            AsrException,
        );
    });

    it('refuses a language the model bundle does not carry', async () => {
        const engine = await makeEngine(new WhisperTestBackend());

        await expect(engine.transcribe(new Float32Array(0), new AsrTranscriptionRequest('de'))).rejects.toThrow(
            AsrException,
        );
    });

    it('only transcribes once initialized', async () => {
        const backend = new WhisperTestBackend();
        const logger = makeLogger();
        const engine = new WhisperEngine(
            new WhisperModel(backend),
            WhisperTokenDecoder.fromAssets(VOCAB, ADDED_TOKENS),
            makeModelSettings(),
            IDENTITY,
            ENCODER_STATE_LOCATION,
            makeWaveformPreparer(logger),
            logger,
        );

        expect(await engine.isReady()).toBe(false);
        await expect(engine.transcribe(new Float32Array(0), new AsrTranscriptionRequest('fr'))).rejects.toThrow(
            AsrException,
        );

        await engine.initialize();
        expect(await engine.isReady()).toBe(true);

        await engine.dispose();
        expect(await engine.isReady()).toBe(false);
        await expect(engine.transcribe(new Float32Array(0), new AsrTranscriptionRequest('fr'))).rejects.toThrow(
            AsrException,
        );
    });

    it('rejects samples outside [-1, 1]', async () => {
        const engine = await makeEngine(new WhisperTestBackend());
        const audio = new Float32Array(16_000);
        audio[0] = 1.5;

        await expect(engine.transcribe(audio, new AsrTranscriptionRequest('fr'))).rejects.toThrow(AsrException);
    });

    it('survives a mid-segment failure and transcribes the next segment', async () => {
        const backend = new WhisperTestBackend();
        backend.tokensToEmit = [0, 0, 50365, 300, 301, 50415, 50417, 400, EOS_TOKEN];
        const engine = await makeEngine(backend);
        backend.failNextStepWith = new Error('native step exploded');

        await expect(engine.transcribe(new Float32Array(0), new AsrTranscriptionRequest('fr'))).rejects.toThrow(
            'native step exploded',
        );

        backend.restartEmissions();
        const transcription = await engine.transcribe(new Float32Array(0), new AsrTranscriptionRequest('fr'));

        expect(transcription.segments).toHaveLength(2);
        expect(transcription.segments[0]).toMatchObject({ startMs: 0, endMs: 1000, text: ' premiere phrase' });
        expect(transcription.tokenIds).toEqual([50365, 300, 301, 50415, 50417, 400, EOS_TOKEN]);
    });

    it('transcribes again after dispose and re-initialize', async () => {
        const backend = new WhisperTestBackend();
        backend.tokensToEmit = [0, 0, 50365, 300, 301, 50415, 50417, 400, EOS_TOKEN];
        const engine = await makeEngine(backend);

        await engine.dispose();
        await engine.dispose();
        backend.restartEmissions();
        await engine.initialize();
        const transcription = await engine.transcribe(new Float32Array(0), new AsrTranscriptionRequest('fr'));

        expect(transcription.segments).toHaveLength(2);
        expect(await engine.isReady()).toBe(true);
    });

    it('rejects a second initialize', async () => {
        const engine = await makeEngine(new WhisperTestBackend());

        await expect(engine.initialize()).rejects.toThrow(AsrException);
    });
});
