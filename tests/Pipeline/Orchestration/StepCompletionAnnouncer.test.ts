jest.mock('@/Core/Container', () => ({
    Container: {
        register: jest.fn(),
        get: jest.fn(),
    },
}));

import { StepKey } from '@/Entity/Value/StepKey';
import { StepCompletionAnnouncer } from '@/Pipeline/Orchestration/StepCompletionAnnouncer';
import { StepCompletion } from '@/Pipeline/Orchestration/Value/StepCompletion';

describe('StepCompletionAnnouncer', () => {
    it('delivers every completion to each subscriber with its encounter and step', () => {
        const announcer = new StepCompletionAnnouncer();
        const received: string[] = [];
        announcer.onStepCompleted((completion) => received.push(`${completion.encounterUuid}:${completion.step}`));

        announcer.announce(new StepCompletion('enc-1', StepKey.Asr));
        announcer.announce(new StepCompletion('enc-2', StepKey.EncounterSummary));

        expect(received).toEqual(['enc-1:asr', 'enc-2:encounter-summary']);
    });

    it('reaches every subscriber subscribed when the announcement started', () => {
        const announcer = new StepCompletionAnnouncer();
        const first: StepKey[] = [];
        const second: StepKey[] = [];
        announcer.onStepCompleted((completion) => first.push(completion.step));
        announcer.onStepCompleted((completion) => second.push(completion.step));

        announcer.announce(new StepCompletion('enc-1', StepKey.Prosody));

        expect(first).toEqual([StepKey.Prosody]);
        expect(second).toEqual([StepKey.Prosody]);
    });

    it('stops delivering to a subscriber once unsubscribed', () => {
        const announcer = new StepCompletionAnnouncer();
        const received: StepKey[] = [];
        const stop = announcer.onStepCompleted((completion) => received.push(completion.step));

        announcer.announce(new StepCompletion('enc-1', StepKey.Asr));
        stop();
        announcer.announce(new StepCompletion('enc-1', StepKey.Prosody));

        expect(received).toEqual([StepKey.Asr]);
    });
});
