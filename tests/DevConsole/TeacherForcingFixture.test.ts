import { FixtureException } from '@/DevConsole/Exception/FixtureException';
import { TeacherForcingFixture } from '@/DevConsole/Value/TeacherForcingFixture';
import { TimestampsMode } from '@/InferenceModel/Asr';

const VALID_FIXTURE = {
    suppress_tokens: [1, 2, 3],
    encoders: { encoder: 'a.pte', state: 'b.pte' },
    modes: {
        notimestamps: {
            window_02: [{ seek: 0, tokens: [50258, 50265, 50360, 50364, 7, 8] }],
            window_01: [{ seek: 0, tokens: [50258, 50265, 50360, 50364, 5] }],
        },
        timestamps: {
            window_01: [{ seek: 0, tokens: [50258, 50265, 50360, 9, 10, 50257] }],
        },
    },
};

describe(TeacherForcingFixture, () => {
    it('parses a valid fixture and exposes sorted segment names', () => {
        const fixture = TeacherForcingFixture.parse(JSON.stringify(VALID_FIXTURE));

        expect(fixture.suppressTokens).toEqual([1, 2, 3]);
        expect(fixture.getSegmentNames(TimestampsMode.WithoutTimestamps)).toEqual(['window_01', 'window_02']);
        expect(fixture.getSegmentNames(TimestampsMode.WithTimestamps)).toEqual(['window_01']);
    });

    it('exposes the segments of a segment', () => {
        const fixture = TeacherForcingFixture.parse(JSON.stringify(VALID_FIXTURE));

        expect(fixture.getSegments('window_01', TimestampsMode.WithoutTimestamps)).toEqual([{ seek: 0, tokens: [50258, 50265, 50360, 50364, 5] }]);
        expect(fixture.getSegments('window_01', TimestampsMode.WithTimestamps)[0].tokens).toContain(50257);
    });

    it('exposes the modes it declares in execution order', () => {
        const fixture = TeacherForcingFixture.parse(JSON.stringify(VALID_FIXTURE));
        const singleMode = TeacherForcingFixture.parse(
            JSON.stringify({ ...VALID_FIXTURE, modes: { notimestamps: VALID_FIXTURE.modes.notimestamps } }),
        );

        expect(fixture.getTimestampsModes()).toEqual(['notimestamps', 'timestamps']);
        expect(singleMode.getTimestampsModes()).toEqual(['notimestamps']);
        expect(singleMode.getSegmentNames(TimestampsMode.WithTimestamps)).toEqual([]);
    });

    it('accepts a fixture declaring a single mode', () => {
        const singleMode = TeacherForcingFixture.parse(
            JSON.stringify({ ...VALID_FIXTURE, modes: { timestamps: VALID_FIXTURE.modes.timestamps } }),
        );

        expect(singleMode.getTimestampsModes()).toEqual(['timestamps']);
        expect(singleMode.getSegments('window_01', TimestampsMode.WithTimestamps)[0].tokens).toContain(50257);
    });

    it('exposes the reference .pte file names without their directory', () => {
        const fixture = TeacherForcingFixture.parse(
            JSON.stringify({ ...VALID_FIXTURE, encoders: { encoder: '/tmp/export/a.pte', state: 'b.pte' } }),
        );

        expect(fixture.referenceEncoderFileName).toBe('a.pte');
        expect(fixture.referenceStateFileName).toBe('b.pte');
    });

    it('rejects a fixture with no mode at all', () => {
        const invalid = { ...VALID_FIXTURE, modes: {} };

        expect(() => TeacherForcingFixture.parse(JSON.stringify(invalid))).toThrow(FixtureException);
    });

    it('rejects a fixture whose tokens are not integers', () => {
        const invalid = JSON.parse(JSON.stringify(VALID_FIXTURE));
        invalid.modes.notimestamps.window_01[0].tokens = [1.5];

        expect(() => TeacherForcingFixture.parse(JSON.stringify(invalid))).toThrow(FixtureException);
    });

    it('rejects a malformed json payload', () => {
        expect(() => TeacherForcingFixture.parse('not json')).toThrow(FixtureException);
    });

    it('throws on an unknown segment', () => {
        const fixture = TeacherForcingFixture.parse(JSON.stringify(VALID_FIXTURE));

        expect(() => fixture.getSegments('window_99', TimestampsMode.WithoutTimestamps)).toThrow(FixtureException);
    });
});
