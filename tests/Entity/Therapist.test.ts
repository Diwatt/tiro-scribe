/**
 * Therapist behavior tests.
 */

import { Therapist } from '@/Entity/Therapist';

describe('Therapist (entity)', () => {
    it('applies defaults on construction', () => {
        const therapist = new Therapist();
        expect(therapist.getUuid()).toHaveLength(36);
        expect(therapist.getBiocode()).toEqual([]);
        expect(therapist.getBiocodeModelVersion()).toBe('');
        expect(therapist.getFarVector()).toEqual([]);
        expect(therapist.getDefaultLanguageTag()).toBe('fr');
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

    it('round-trips the speaker model version of the biocode', () => {
        const therapist = new Therapist({ biocodeModelVersion: 'speaker-campp@1.2.0' });
        expect(therapist.getBiocodeModelVersion()).toBe('speaker-campp@1.2.0');

        therapist.setBiocodeModelVersion('speaker-campp@1.3.0');
        expect(therapist.getBiocodeModelVersion()).toBe('speaker-campp@1.3.0');
    });

    it('keeps explicit values over defaults', () => {
        const therapist = new Therapist({ email: 'a@b.c', name: 'House' });
        expect(therapist.getEmail()).toBe('a@b.c');
        expect(therapist.getName()).toBe('House');
    });


});
