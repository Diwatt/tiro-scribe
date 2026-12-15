import { Container } from '@/Core/Container';
import type { SpokenPhrase } from '@/Entity/SpokenPhrase';
import type { SpeechAct } from './Value/SpeechAct';

/**
 * SpeechActPhraseLinker - attaches each vad phrase to at most one speech act,
 * the one with the strictly maximal overlap. The act list includes the excluded
 * turns so a phrase of a doubtful turn is never absorbed by a retained
 * neighbour; a tie leaves the phrase unattached rather than guessed.
 */
export class SpeechActPhraseLinker {
    public link(acts: readonly SpeechAct[], phrases: readonly SpokenPhrase[]): SpeechAct[] {
        const phrasesByActIndex = new Map<number, SpokenPhrase[]>();
        for (const phrase of phrases) {
            const actIndex = this.getOwnerIndexOf(acts, phrase);
            if (actIndex === null) {
                continue;
            }
            const ownerPhrases = phrasesByActIndex.get(actIndex) ?? [];
            ownerPhrases.push(phrase);
            phrasesByActIndex.set(actIndex, ownerPhrases);
        }

        return acts.map((act, index) => {
            const attached = phrasesByActIndex.get(index);
            if (attached == null) {
                return act;
            }
            const sorted = [...attached].sort((first, second) => first.getStartMs() - second.getStartMs());

            return act.withPhrases(sorted);
        });
    }

    private getOwnerIndexOf(acts: readonly SpeechAct[], phrase: SpokenPhrase): number | null {
        let bestOverlap = 0;
        let bestIndex: number | null = null;
        let hasTie = false;
        acts.forEach((act, index) => {
            const overlap = this.getOverlapOf(act, phrase);
            if (overlap <= 0) {
                return;
            }
            if (overlap > bestOverlap) {
                bestOverlap = overlap;
                bestIndex = index;
                hasTie = false;
                return;
            }
            if (overlap === bestOverlap) {
                hasTie = true;
            }
        });

        return hasTie ? null : bestIndex;
    }

    private getOverlapOf(act: SpeechAct, phrase: SpokenPhrase): number {
        const overlapStartMs = Math.max(act.startTime, phrase.getStartMs());
        const overlapEndMs = Math.min(act.endTime, phrase.getEndMs());

        return Math.max(0, overlapEndMs - overlapStartMs);
    }
}

Container.register(SpeechActPhraseLinker, () => new SpeechActPhraseLinker());
