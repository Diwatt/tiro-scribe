import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import { z } from 'zod';
import { ScenarioException } from '../Exception/ScenarioException';
import { Guest } from './Guest';
import { TherapistSample } from './TherapistSample';
import { Session } from './Session';

dayjs.extend(utc);

/** Pack - the validated manifest.json of a pushed pack: guests in
 * manifest order with their session files and dates, plus the optional
 * therapist sample. */
export class Pack {
    public static readonly MANIFEST_VERSION = 1;
    public static readonly MANIFEST_FILE_NAME = 'manifest.json';
    private static readonly SESSION_SCHEMA = z.object({
        id: z.string().min(1),
        file: z.string().min(1),
        recordedAt: z.string().min(1),
        durationSec: z.number().positive(),
    });
    private static readonly SCHEMA = z.object({
        version: z.literal(Pack.MANIFEST_VERSION).default(Pack.MANIFEST_VERSION),
        packId: z.string().min(1).default('scenario'),
        guests: z
            .array(
                z.object({
                    id: z.string().min(1),
                    label: z.string().min(1),
                    sessions: z.array(Pack.SESSION_SCHEMA).min(1),
                }),
            )
            .min(1),
        practitionerSample: z
            .object({
                file: z.string().min(1),
                durationSec: z.number().positive(),
            })
            .optional(),
    });

    public constructor(
        public readonly packId: string,
        public readonly guests: readonly Guest[],
        public readonly therapistSample: TherapistSample | null,
    ) {}

    /** @throws {ScenarioException} When the payload is not a valid manifest. */
    public static fromJson(raw: unknown): Pack {
        const parsed = Pack.SCHEMA.safeParse(raw);
        if (!parsed.success) {
            throw new ScenarioException(
                `Invalid scenario manifest: ${parsed.error.message}`,
                'INVALID_MANIFEST',
            );
        }
        const payload = parsed.data;
        const guests = payload.guests.map(
            (guest) =>
                new Guest(
                    guest.id,
                    guest.label,
                    guest.sessions.map((session) => Pack.toSession(session, guest.id)),
                ),
        );
        // the manifest key keeps the pack's own word
        const sample = payload.practitionerSample;

        return new Pack(
            payload.packId,
            guests,
            sample === undefined ? null : new TherapistSample(sample.file, sample.durationSec),
        );
    }

    public getGuest(guestId: string): Guest | null {
        return this.guests.find((guest) => guest.id === guestId) ?? null;
    }

    private static toSession(
        session: z.infer<typeof Pack.SESSION_SCHEMA>,
        guestId: string,
    ): Session {
        const recordedAt = dayjs.utc(session.recordedAt);
        if (!recordedAt.isValid()) {
            throw new ScenarioException(
                `Session ${session.id} of guest ${guestId} carries an unreadable recordedAt: ${session.recordedAt}`,
                'INVALID_MANIFEST',
            );
        }

        return new Session(session.id, session.file, recordedAt, session.durationSec);
    }
}
