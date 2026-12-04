/**
 * Therapist behavior tests.
 */

import { Therapist } from '@/Entity/Therapist';

describe('Therapist (entity)', () => {
    it('applies defaults on construction', () => {
        const therapist = new Therapist();
        expect(therapist.getUuid()).toHaveLength(36);
        expect(therapist.getBiocode()).toEqual([]);
        expect(therapist.getFarVector()).toEqual([]);
        expect(therapist.getDefaultLanguageTag()).toBe('fr');
        expect(therapist.getPasswordHash()).toBe('');
        expect(therapist.getYearsOfExperience()).toBeNull();
    });

    it('keeps the far capture as its own reference, never merged into the close one', () => {
        const therapist = new Therapist({ biocode: [0.5, 0.5], farVector: [0.1, 0.2] });
        expect(therapist.getBiocode()).toEqual([0.5, 0.5]);
        expect(therapist.getFarVector()).toEqual([0.1, 0.2]);

        therapist.setFarVector([0.3]);
        expect(therapist.getFarVector()).toEqual([0.3]);
        expect(therapist.getBiocode()).toEqual([0.5, 0.5]);
    });

    it('keeps explicit values over defaults', () => {
        const therapist = new Therapist({ email: 'a@b.c', name: 'House' });
        expect(therapist.getEmail()).toBe('a@b.c');
        expect(therapist.getName()).toBe('House');
    });

    describe('isValidPassword', () => {
        it('returns true when hash matches stored', () => {
            const therapist = new Therapist({});
            const hash = 'a1b2c3d4e5';
            therapist.passwordHash = hash;
            expect(therapist.isValidPassword(hash)).toBe(true);
        });

        it('returns false when hash does not match', () => {
            const therapist = new Therapist({});
            therapist.passwordHash = 'correct_hash';
            expect(therapist.isValidPassword('wrong_hash')).toBe(false);
        });
    });
});
