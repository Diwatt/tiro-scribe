import { AsrException } from '@/Exception';
import { EventLoop } from '@/Util/EventLoop';
import { WhisperTranscriber, NextTokenRules, WhisperModelSettings, WhisperTokenDecoder, WhisperModel } from '@/InferenceModel/Asr';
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

const makeModelSettings = (): WhisperModelSettings =>
    new WhisperModelSettings(EOS_TOKEN, 50258, 50364, 50365, [], [220, EOS_TOKEN], 50, { fr: 50265 }, 50360);

const silence = (): Float32Array => new Float32Array(WhisperModel.WAVEFORM_SAMPLES);

const makeDecoder = async (backend: WhisperTestBackend): Promise<WhisperTranscriber> => {
    const model = new WhisperModel(backend);
    await model.load('/tmp/whisper-turbo-encode.pte', '/tmp/whisper-turbo-state.pte');

    return new WhisperTranscriber(
        model,
        WhisperTokenDecoder.fromAssets(VOCAB, ADDED_TOKENS),
        makeModelSettings(),
        new NextTokenRules(makeModelSettings()),
    );
};

describe(WhisperTranscriber, () => {
    it('cuts the generated tokens into one segment per closed timestamp pair', async () => {
        const backend = new WhisperTestBackend();
        backend.tokensToEmit = [0, 0, 50365, 300, 301, 50415, 50417, 400, EOS_TOKEN];
        const decoder = await makeDecoder(backend);

        const run = await decoder.transcribe(silence(), 'fr');

        expect(run.segments).toHaveLength(2);
        expect(run.segments[0]).toMatchObject({ startMs: 0, endMs: 1000, text: ' premiere phrase' });
        expect(run.segments[1]).toMatchObject({
            startMs: 1040,
            endMs: WhisperTranscriber.SEGMENT_MS,
            text: ' fin',
        });
        // the picked token scores 12 over ~51k competitors at 0: a high but
        // honest confidence, never a constant 1
        expect(run.segments[0].confidence).toBeGreaterThan(0.5);
        expect(run.segments[0].confidence).toBeLessThan(1);
        expect(run.segments[1].confidence).toBeGreaterThan(0.5);
        expect(run.nbGeneratedTokens).toBe(7);
        expect(run.nbDecodeSteps).toBe(9);
        // timestamps (50365+) sit above the special range [sot..notimestamps]
        expect(run.nbSpecialTokens).toBe(0);
        expect(run.isTruncated).toBe(false);
        expect(run.nbLoopBreaks).toBe(0);
        expect(backend.nbMemorizeCalls).toBe(1);
    });

    it('stops at the model memory cap and closes the trailing text at the segment length', async () => {
        const backend = new WhisperTestBackend();
        // a rotating tail of 26 distinct ids: no repeated block, and 26 distinct
        // ids in the 32-token review segment keeps the compression guard silent —
        // the memory cap is what ends the run
        const fillerTail = Array.from({ length: 253 }, (_, index) => 500 + (index % 26));
        backend.tokensToEmit = [0, 0, 50365, ...fillerTail];
        const decoder = await makeDecoder(backend);

        const run = await decoder.transcribe(silence(), 'fr');

        expect(run.nbDecodeSteps).toBe(3 + (256 - 3) - 1);
        expect(run.isTruncated).toBe(true);
        expect(run.nbLoopBreaks).toBe(0);
        expect(run.loopBreakMs).toBeNull();
        expect(run.segments).toHaveLength(1);
        expect(run.segments[0].startMs).toBe(0);
        expect(run.segments[0].endMs).toBe(WhisperTranscriber.SEGMENT_MS);
        expect(run.segments[0].confidence).toBeGreaterThan(0.5);
    });

    it('cuts a stuck loop back to one pattern occurrence and reports where it was cut', async () => {
        const backend = new WhisperTestBackend();
        backend.tokensToEmit = [0, 0, 50365, 300, 301, 50415, ...new Array<number>(40).fill(300)];
        const decoder = await makeDecoder(backend);

        const run = await decoder.transcribe(silence(), 'fr');

        // the ratio check starts once 32 tokens exist; 28 identical tokens over
        // the last 32 give a ratio of 8, far above the threshold of 5
        expect(run.nbGeneratedTokens).toBe(32);
        expect(run.nbDecodeSteps).toBe(3 + 31);
        expect(run.isTruncated).toBe(true);
        expect(run.nbLoopBreaks).toBe(1);
        expect(run.loopBreakMs).toBe(1000);
        expect(run.segments).toHaveLength(2);
        expect(run.segments[0]).toMatchObject({ startMs: 0, endMs: 1000, text: ' premiere phrase' });
        expect(run.segments[0].confidence).toBeGreaterThan(0.5);
        expect(run.segments[1]).toMatchObject({ startMs: 1000, endMs: WhisperTranscriber.SEGMENT_MS, text: ' premiere' });
        expect(run.segments[1].confidence).toBe(WhisperTranscriber.LOOP_BREAK_CONFIDENCE);
    });

    it('never touches natural speech repetitions', async () => {
        const backend = new WhisperTestBackend();
        backend.tokensToEmit = [0, 0, 50365, 300, 301, 300, 301, 300, 301, 400, EOS_TOKEN];
        const decoder = await makeDecoder(backend);

        const run = await decoder.transcribe(silence(), 'fr');

        expect(run.nbLoopBreaks).toBe(0);
        expect(run.isTruncated).toBe(false);
        expect(run.loopBreakMs).toBeNull();
        expect(run.segments).toHaveLength(1);
        expect(run.segments[0].text).toBe(' premiere phrase premiere phrase premiere phrase fin');
        expect(run.segments[0].confidence).toBeGreaterThan(0.5);
        expect(run.segments[0].confidence).toBeLessThan(1);
    });

    it('flags the fast repeated tail of a piece the token ratio missed', async () => {
        const backend = new WhisperTestBackend();
        // one word repeated eight times inside a two-timestamp piece: the copies
        // sit inside a diverse tail, the compression ratio stays silent
        backend.tokensToEmit = [
            0, 0, 50365, 300, 50415, 50416, ...new Array<number>(8).fill(301), 50417, EOS_TOKEN,
        ];
        const decoder = await makeDecoder(backend);

        const run = await decoder.transcribe(silence(), 'fr');

        expect(run.isTruncated).toBe(true);
        expect(run.nbLoopBreaks).toBe(1);
        expect(run.loopBreakMs).toBe(1_020);
        expect(run.segments).toHaveLength(2);
        expect(run.segments[0]).toMatchObject({ startMs: 0, endMs: 1_000, text: ' premiere' });
        expect(run.segments[0].confidence).toBeGreaterThan(0.5);
        expect(run.segments[1].confidence).toBe(WhisperTranscriber.LOOP_BREAK_CONFIDENCE);
    });

    it('never flags a repeated tail the piece reads at a natural pace', async () => {
        const backend = new WhisperTestBackend();
        // four repeats of one word spread over a whole second: real speech
        backend.tokensToEmit = [0, 0, 50365, 300, 301, 301, 301, 301, 400, EOS_TOKEN];
        const decoder = await makeDecoder(backend);

        const run = await decoder.transcribe(silence(), 'fr');

        expect(run.nbLoopBreaks).toBe(0);
        expect(run.isTruncated).toBe(false);
        expect(run.loopBreakMs).toBeNull();
        expect(run.segments[0].confidence).toBeGreaterThan(0.5);
    });

    it('rejects samples outside [-1, 1]', async () => {
        const decoder = await makeDecoder(new WhisperTestBackend());
        const waveform = silence();
        waveform[0] = 1.5;

        await expect(decoder.transcribe(waveform, 'fr')).rejects.toThrow(AsrException);
    });

    it('rejects a waveform shorter than the frozen 30 s segment', async () => {
        const decoder = await makeDecoder(new WhisperTestBackend());

        await expect(decoder.transcribe(new Float32Array(100), 'fr')).rejects.toThrow(AsrException);
    });

    it('yields to the event loop during decoding without changing the result', async () => {
        const backend = new WhisperTestBackend();
        backend.tokensToEmit = [0, 0, 50365, 300, 301, 50415, 50417, 400, EOS_TOKEN];
        const decoder = await makeDecoder(backend);
        const yieldSpy = jest.spyOn(EventLoop, 'yield').mockResolvedValue(undefined);
        let now = 0;
        jest.spyOn(Date, 'now').mockImplementation(() => (now += 20));

        try {
            const run = await decoder.transcribe(silence(), 'fr');

            expect(yieldSpy).toHaveBeenCalled();
            expect(run.segments).toHaveLength(2);
            expect(run.segments[0]).toMatchObject({ startMs: 0, endMs: 1000, text: ' premiere phrase' });
            expect(run.segments[1]).toMatchObject({
                startMs: 1040,
                endMs: WhisperTranscriber.SEGMENT_MS,
                text: ' fin',
            });
            expect(run.nbGeneratedTokens).toBe(7);
            expect(run.nbDecodeSteps).toBe(9);
        } finally {
            jest.restoreAllMocks();
        }
    });
});
