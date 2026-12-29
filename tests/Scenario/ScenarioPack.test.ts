jest.mock('@/Core/Container', () => ({
    Container: {
        register: jest.fn(),
        get: jest.fn(() => undefined),
    },
}));

import { ScenarioException } from '@/Scenario/Exception/ScenarioException';
import { ScenarioPack } from '@/Scenario/Value/ScenarioPack';

const VALID_MANIFEST = {
    version: 1,
    packId: 'metamorphose',
    guests: [
        {
            id: 'guest-1',
            label: 'Invité 1',
            sessions: [
                { id: 'guest-1-s1', file: 'guest-1/s1.wav', recordedAt: '2026-01-05T09:00:00.000Z', durationSec: 1500 },
                { id: 'guest-1-s2', file: 'guest-1/s2.wav', recordedAt: '2026-01-08T09:00:00.000Z', durationSec: 1440 },
            ],
        },
        {
            id: 'guest-2',
            label: 'Invité 2',
            sessions: [
                { id: 'guest-2-s1', file: 'guest-2/s1.wav', recordedAt: '2026-01-05T09:00:00.000Z', durationSec: 1490 },
            ],
        },
    ],
    practitionerSample: { file: 'practitioner.wav', durationSec: 45 },
};

describe('ScenarioPack.fromJson', () => {
    it('keeps the guests and their sessions in manifest order with UTC dates', () => {
        const pack = ScenarioPack.fromJson(VALID_MANIFEST);

        expect(pack.packId).toBe('metamorphose');
        expect(pack.guests.map((guest) => guest.id)).toEqual(['guest-1', 'guest-2']);
        expect(pack.guests[0]?.sessions.map((session) => session.id)).toEqual(['guest-1-s1', 'guest-1-s2']);
        expect(pack.guests[0]?.sessions[0]?.recordedAt.toISOString()).toBe('2026-01-05T09:00:00.000Z');
        expect(pack.guests[0]?.sessions[0]?.durationSec).toBe(1500);
    });

    it('reads the optional practitioner sample', () => {
        const pack = ScenarioPack.fromJson(VALID_MANIFEST);

        expect(pack.practitionerSample?.file).toBe('practitioner.wav');
        expect(pack.practitionerSample?.durationSec).toBe(45);
    });

    it('leaves the practitioner sample null when the manifest carries none', () => {
        const withoutSample: unknown = { ...VALID_MANIFEST, practitionerSample: undefined };
        const pack = ScenarioPack.fromJson(withoutSample);

        expect(pack.practitionerSample).toBeNull();
    });

    it('accepts a bare manifest without version or packId', () => {
        const bare: unknown = { guests: VALID_MANIFEST.guests };
        const pack = ScenarioPack.fromJson(bare);

        expect(pack.packId).toBe('scenario');
        expect(pack.guests).toHaveLength(2);
    });

    it('finds a guest by id, null for an unknown one', () => {
        const pack = ScenarioPack.fromJson(VALID_MANIFEST);

        expect(pack.getGuest('guest-2')?.label).toBe('Invité 2');
        expect(pack.getGuest('guest-9')).toBeNull();
    });

    it('rejects a manifest without guests', () => {
        expect(() => ScenarioPack.fromJson({ ...VALID_MANIFEST, guests: [] })).toThrow(ScenarioException);
    });

    it('rejects an unsupported manifest version', () => {
        expect(() => ScenarioPack.fromJson({ ...VALID_MANIFEST, version: 2 })).toThrow(ScenarioException);
    });

    it('rejects a session without a file', () => {
        const broken = {
            ...VALID_MANIFEST,
            guests: [
                {
                    id: 'guest-1',
                    label: 'Invité 1',
                    sessions: [{ id: 'guest-1-s1', file: '', recordedAt: '2026-01-05T09:00:00.000Z', durationSec: 1 }],
                },
            ],
        };

        expect(() => ScenarioPack.fromJson(broken)).toThrow(ScenarioException);
    });

    it('rejects an unreadable session date', () => {
        const broken = {
            ...VALID_MANIFEST,
            guests: [
                {
                    id: 'guest-1',
                    label: 'Invité 1',
                    sessions: [{ id: 'guest-1-s1', file: 'a.wav', recordedAt: 'not-a-date', durationSec: 1 }],
                },
            ],
        };

        expect(() => ScenarioPack.fromJson(broken)).toThrow(ScenarioException);
    });
});
