import { Container } from '@/Core/Container';
import type { SpokenPhrase } from '@/Entity/SpokenPhrase';
import { PauseSpan } from './Value/PauseSpan';
import type { SpeechAct } from './Value/SpeechAct';

/**
 * TurnPauseFinder - the silences inside one speech act, read from the vad
 * phrases linked to it: the gaps between consecutive phrases of the act. The
 * phrase map is the fine clock the recording already carries, so no pipeline
 * pass changes to measure them.
 */
export class TurnPauseFinder {
    public getPausesOf(act: SpeechAct): PauseSpan[] {
        return this.getGapsOf([...act.phrases].sort((first, second) => first.getStartMs() - second.getStartMs()));
    }

    private getGapsOf(phrases: readonly SpokenPhrase[]): PauseSpan[] {
        const pauses: PauseSpan[] = [];
        for (let index = 1; index < phrases.length; index++) {
            const previousEndMs = (phrases[index - 1] as SpokenPhrase).getEndMs();
            const nextStartMs = (phrases[index] as SpokenPhrase).getStartMs();
            if (nextStartMs > previousEndMs) {
                pauses.push(new PauseSpan(previousEndMs, nextStartMs));
            }
        }

        return pauses;
    }
}

Container.register(TurnPauseFinder, () => new TurnPauseFinder());
