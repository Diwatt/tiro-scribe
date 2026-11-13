import { z } from 'zod';
import { FixtureException } from '../Fixture/FixtureException';

/**
 * TeacherForcingFixture – Zod boundary over the device teacher-forcing
 * fixtures (fixtures-local/device_teacher_forcing.json, pushed over adb).
 * The file is untrusted: everything crosses through this schema before the
 * runner touches it. Each segment replays one reference decoding segment:
 * the mel seek it started at and the full token list consumed by
 * decode_step (prompt tokens first, the final EOS only when the last
 * predicted token was EOS).
 */

const SEGMENT = z.object({
    seek: z.number().int().nonnegative(),
    tokens: z.array(z.number().int().nonnegative()).min(1),
});

const MODE = z.record(z.string(), z.array(SEGMENT));

const ENCODERS = z.object({
    encoder: z.string().min(1),
    state: z.string().min(1),
});

const MODES = z
    .object({
        notimestamps: MODE.optional(),
        timestamps: MODE.optional(),
    })
    .refine((modes) => modes.notimestamps != null || modes.timestamps != null, {
        message: 'at least one mode must be declared',
    });

const FIXTURE = z.object({
    suppress_tokens: z.array(z.number().int().nonnegative()),
    encoders: ENCODERS,
    modes: MODES,
});

export type TeacherForcingSegment = z.infer<typeof TeacherForcingFixture.SEGMENT>;
export type TeacherForcingMode = z.infer<typeof TeacherForcingFixture.MODE>;
export type TeacherForcingModeName = 'notimestamps' | 'timestamps';

export class TeacherForcingFixture {
    public static readonly SEGMENT = SEGMENT;
    public static readonly MODE = MODE;
    public static readonly FIXTURE = FIXTURE;
    /** Benchmark execution order. */
    private static readonly MODE_NAMES: readonly TeacherForcingModeName[] = ['notimestamps', 'timestamps'];

    public constructor(
        public readonly suppressTokens: readonly number[],
        public readonly referenceEncoderPath: string,
        public readonly referenceStatePath: string,
        private readonly modes: Readonly<Partial<Record<TeacherForcingModeName, TeacherForcingMode>>>,
    ) {}

    public static parse(raw: string): TeacherForcingFixture {
        let parsed: unknown;
        try {
            parsed = JSON.parse(raw);
        } catch {
            throw new FixtureException('Teacher-forcing fixture is not valid JSON', 'FIXTURE_MALFORMED');
        }
        const result = TeacherForcingFixture.FIXTURE.safeParse(parsed);
        if (!result.success) {
            throw new FixtureException(`Invalid teacher-forcing fixture: ${result.error.message}`, 'FIXTURE_INVALID');
        }

        return new TeacherForcingFixture(
            result.data.suppress_tokens,
            result.data.encoders.encoder,
            result.data.encoders.state,
            result.data.modes,
        );
    }

    /** The modes the fixture declares, in benchmark execution order. */
    public modeNames(): TeacherForcingModeName[] {
        return TeacherForcingFixture.MODE_NAMES.filter((mode) => this.modes[mode] != null);
    }

    public windowNames(mode: TeacherForcingModeName): string[] {
        return Object.keys(this.modes[mode] ?? {}).sort();
    }

    public segments(windowName: string, mode: TeacherForcingModeName): readonly TeacherForcingSegment[] {
        const segments = (this.modes[mode] ?? {})[windowName];
        if (segments == null) {
            throw new FixtureException(
                `Teacher-forcing fixture has no segments for '${windowName}' (${mode})`,
                'FIXTURE_MISSING_WINDOW',
            );
        }

        return segments;
    }

    /** The .pte files the reference was generated with, by base name. */
    public referenceFileNames(): { readonly encoder: string; readonly state: string } {
        const baseName = (path: string): string => path.split('/').pop() ?? path;

        return { encoder: baseName(this.referenceEncoderPath), state: baseName(this.referenceStatePath) };
    }
}
