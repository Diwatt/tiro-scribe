import type { EmbeddingIndexPreparer } from '@/Retrieval';
import { PatientIndexPreparation } from '@/Retrieval';
import { SearchPreparation } from '@/ViewModel/PatientSearch/SearchPreparation';

const preparationOf = (isModelAvailable: boolean): PatientIndexPreparation =>
    new PatientIndexPreparation(isModelAvailable, 2, 2);

const preparerOf = (prepare: jest.Mock): EmbeddingIndexPreparer =>
    ({ prepare, releaseModel: jest.fn().mockResolvedValue(undefined) }) as unknown as EmbeddingIndexPreparer;

describe('SearchPreparation', () => {
    it('answers the preparation and marks the index ready when the model is available', async () => {
        const searchPreparation = new SearchPreparation(
            preparerOf(jest.fn().mockResolvedValue(preparationOf(true))),
        );

        const preparation = await searchPreparation.prepare('patient-1');

        expect(preparation?.isModelAvailable).toBe(true);
        expect(searchPreparation.isReady()).toBe(true);
    });

    it('leaves the index not ready when the model is unavailable', async () => {
        const searchPreparation = new SearchPreparation(
            preparerOf(jest.fn().mockResolvedValue(preparationOf(false))),
        );

        await searchPreparation.prepare('patient-1');

        expect(searchPreparation.isReady()).toBe(false);
    });

    it('answers null when a newer preparation took the place of this one', async () => {
        let releaseFirst: (preparation: PatientIndexPreparation) => void = () => undefined;
        const firstAttempt = new Promise<PatientIndexPreparation>((resolve) => {
            releaseFirst = resolve;
        });
        const searchPreparation = new SearchPreparation(
            preparerOf(jest.fn().mockReturnValueOnce(firstAttempt).mockResolvedValue(preparationOf(true))),
        );

        const overtaken = searchPreparation.prepare('patient-1');
        const latest = await searchPreparation.prepare('patient-1');
        releaseFirst(preparationOf(false));

        expect(await overtaken).toBeNull();
        expect(latest?.isModelAvailable).toBe(true);
        expect(searchPreparation.isReady()).toBe(true);
    });

    it('swallows the failure of an overtaken preparation', async () => {
        let rejectFirst: (error: Error) => void = () => undefined;
        const firstAttempt = new Promise<PatientIndexPreparation>((_resolve, reject) => {
            rejectFirst = reject;
        });
        const searchPreparation = new SearchPreparation(
            preparerOf(jest.fn().mockReturnValueOnce(firstAttempt).mockResolvedValue(preparationOf(true))),
        );

        const overtaken = searchPreparation.prepare('patient-1');
        await searchPreparation.prepare('patient-1');
        rejectFirst(new Error('index down'));

        expect(await overtaken).toBeNull();
    });

    it('propagates the failure of the current preparation', async () => {
        const searchPreparation = new SearchPreparation(
            preparerOf(jest.fn().mockRejectedValue(new Error('index down'))),
        );

        await expect(searchPreparation.prepare('patient-1')).rejects.toThrow('index down');
    });

    it('settles awaitReady even when the preparation failed', async () => {
        const searchPreparation = new SearchPreparation(
            preparerOf(jest.fn().mockRejectedValue(new Error('index down'))),
        );

        await expect(searchPreparation.prepare('patient-1')).rejects.toThrow('index down');

        await expect(searchPreparation.awaitReady()).resolves.toBeUndefined();
    });

    it('drops the running attempt and the readiness on cancel', async () => {
        let releaseAttempt: (preparation: PatientIndexPreparation) => void = () => undefined;
        const pendingAttempt = new Promise<PatientIndexPreparation>((resolve) => {
            releaseAttempt = resolve;
        });
        const searchPreparation = new SearchPreparation(
            preparerOf(jest.fn().mockReturnValue(pendingAttempt)),
        );

        const attempt = searchPreparation.prepare('patient-1');
        searchPreparation.cancel();
        releaseAttempt(preparationOf(true));

        expect(await attempt).toBeNull();
        expect(searchPreparation.isReady()).toBe(false);
    });

    it('releases the model through the index preparer', async () => {
        const releaseModel = jest.fn().mockResolvedValue(undefined);
        const searchPreparation = new SearchPreparation({
            prepare: jest.fn(),
            releaseModel,
        } as unknown as EmbeddingIndexPreparer);

        await searchPreparation.releaseModel();

        expect(releaseModel).toHaveBeenCalledTimes(1);
    });

    it('forgets the readiness and asks for a reload once the model is released', async () => {
        const searchPreparation = new SearchPreparation(
            preparerOf(jest.fn().mockResolvedValue(preparationOf(true))),
        );
        await searchPreparation.prepare('patient-1');
        expect(searchPreparation.hasReleasedModel()).toBe(false);

        await searchPreparation.releaseModel();

        expect(searchPreparation.isReady()).toBe(false);
        expect(searchPreparation.hasReleasedModel()).toBe(true);
    });

    it('loads the model again on the preparation that follows a release', async () => {
        const searchPreparation = new SearchPreparation(
            preparerOf(jest.fn().mockResolvedValue(preparationOf(true))),
        );
        await searchPreparation.releaseModel();

        await searchPreparation.prepare('patient-1');

        expect(searchPreparation.hasReleasedModel()).toBe(false);
        expect(searchPreparation.isReady()).toBe(true);
    });

    it('forgets a release on cancel', async () => {
        const searchPreparation = new SearchPreparation(
            preparerOf(jest.fn().mockResolvedValue(preparationOf(true))),
        );
        await searchPreparation.releaseModel();

        searchPreparation.cancel();

        expect(searchPreparation.hasReleasedModel()).toBe(false);
    });
});
