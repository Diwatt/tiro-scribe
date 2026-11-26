import { z } from 'zod';
import { TimestampsMode } from '@/InferenceModel/Asr';
import { FixtureException } from '../Exception/FixtureException';

export type TeacherForcingSegment = z.infer<typeof TeacherForcingFixture.SEGMENT_SCHEMA>;
export type TeacherForcingSegments = z.infer<typeof TeacherForcingFixture.SEGMENTS_SCHEMA>;

/**
 * Reference token streams the teacher-forcing benchmark replays, parsed from the pushed
 * device_teacher_forcing.json. Each segment is one decoder pass: the mel seek it started at and every token
 * fed to decode_step (prompt first).
 */
export class TeacherForcingFixture {
    public static readonly SEGMENT_SCHEMA = z.object({
        seek: z.number().int().nonnegative(),
        tokens: z.array(z.number().int().nonnegative()).min(1),
    });
    public static readonly SEGMENTS_SCHEMA = z.record(z.string(), z.array(TeacherForcingFixture.SEGMENT_SCHEMA));
    public static readonly FILE_SCHEMA = z.object({
        suppress_tokens: z.array(z.number().int().nonnegative()),
        encoders: z.object({ encoder: z.string().min(1), state: z.string().min(1) }),
        modes: z
            .object({
                notimestamps: TeacherForcingFixture.SEGMENTS_SCHEMA.optional(),
                timestamps: TeacherForcingFixture.SEGMENTS_SCHEMA.optional(),
            })
            .refine((modes) => modes.notimestamps != null || modes.timestamps != null, {
                message: 'at least one mode must be declared',
            }),
    });
    private static readonly EXECUTION_ORDER: readonly TimestampsMode[] = [
        TimestampsMode.WithoutTimestamps,
        TimestampsMode.WithTimestamps,
    ];

    public constructor(
        public readonly suppressTokens: readonly number[],
        public readonly referenceEncoderFileName: string,
        public readonly referenceStateFileName: string,
        private readonly segmentsByMode: Readonly<Partial<Record<TimestampsMode, TeacherForcingSegments>>>,
    ) {}

    /** @throws {FixtureException} When the file is not JSON or does not match the schema. */
    public static parse(json: string): TeacherForcingFixture {
        let payload: unknown;
        try {
            payload = JSON.parse(json);
        } catch {
            throw new FixtureException('Teacher-forcing fixture is not valid JSON', 'FIXTURE_MALFORMED');
        }
        const parsed = TeacherForcingFixture.FILE_SCHEMA.safeParse(payload);
        if (!parsed.success) {
            throw new FixtureException(`Invalid teacher-forcing fixture: ${parsed.error.message}`, 'FIXTURE_INVALID');
        }

        return new TeacherForcingFixture(
            parsed.data.suppress_tokens,
            TeacherForcingFixture.getFileName(parsed.data.encoders.encoder),
            TeacherForcingFixture.getFileName(parsed.data.encoders.state),
            parsed.data.modes,
        );
    }

    /** The modes the fixture declares, in execution order. */
    public getTimestampsModes(): TimestampsMode[] {
        return TeacherForcingFixture.EXECUTION_ORDER.filter((mode) => this.segmentsByMode[mode] != null);
    }

    public getSegmentNames(mode: TimestampsMode): string[] {
        return Object.keys(this.segmentsByMode[mode] ?? {}).sort();
    }

    /** @throws {FixtureException} When the segment is absent for this mode. */
    public getSegments(segmentName: string, mode: TimestampsMode): readonly TeacherForcingSegment[] {
        const segments = (this.segmentsByMode[mode] ?? {})[segmentName];
        if (segments == null) {
            throw new FixtureException(
                `Teacher-forcing fixture has no segments for '${segmentName}' (${mode})`,
                'FIXTURE_MISSING_SEGMENT',
            );
        }

        return segments;
    }

    private static getFileName(path: string): string {
        return path.split('/').pop() ?? path;
    }
}
