import { Container } from '@/Core/Container';
import type { LlmArbitrationRequest } from './Value/LlmArbitrationRequest';
import type { LlmArbitrationTurn } from './Value/LlmArbitrationTurn';
import type { SpeakerArbitrationDecision } from './Value/SpeakerArbitrationDecision';
import { SpeakerArbitrationReason } from './Value/SpeakerArbitrationDecision';

/**
 * SpeakerArbitrationConsensus - the cross-group guard: the same turn may be
 * proposed by one, two or three overlapping groups. A candidate (acoustic
 * evidence) takes the decision unless two groups contradict each other. A turn
 * the diarization trusted may only move on dialogue coherence, and every
 * proposing group must agree - a single contradictory proposal keeps the status
 * quo.
 */
export class SpeakerArbitrationConsensus {
    public resolve(
        requests: readonly LlmArbitrationRequest[],
        decisions: readonly SpeakerArbitrationDecision[],
    ): readonly SpeakerArbitrationDecision[] {
        const proposalsByTurnId = this.getProposalsByTurnId(decisions);
        const accepted: SpeakerArbitrationDecision[] = [];
        for (const arbitrationTurn of SpeakerArbitrationConsensus.getDistinctTurnsOf(requests)) {
            const proposals = proposalsByTurnId.get(arbitrationTurn.turn.id) ?? [];
            const proposal = proposals[0];
            if (
                proposal !== undefined &&
                this.isAcceptable(arbitrationTurn, proposals) &&
                proposal.speakerLabel !== arbitrationTurn.turn.speakerLabel
            ) {
                accepted.push(proposal);
            }
        }

        return accepted;
    }

    /** The same turn seen by several overlapping groups counts once. */
    private static getDistinctTurnsOf(requests: readonly LlmArbitrationRequest[]): readonly LlmArbitrationTurn[] {
        const turnsById = new Map<string, LlmArbitrationTurn>();
        for (const request of requests) {
            for (const arbitrationTurn of request.turns) {
                turnsById.set(arbitrationTurn.turn.id, arbitrationTurn);
            }
        }

        return [...turnsById.values()];
    }

    private getProposalsByTurnId(
        decisions: readonly SpeakerArbitrationDecision[],
    ): Map<string, readonly SpeakerArbitrationDecision[]> {
        const proposalsByTurnId = new Map<string, SpeakerArbitrationDecision[]>();
        for (const decision of decisions) {
            proposalsByTurnId.set(decision.turnId, [...(proposalsByTurnId.get(decision.turnId) ?? []), decision]);
        }

        return proposalsByTurnId;
    }

    private isAcceptable(
        arbitrationTurn: LlmArbitrationTurn,
        proposals: readonly SpeakerArbitrationDecision[],
    ): boolean {
        if (proposals.length === 0) {
            return false;
        }
        if (new Set(proposals.map((proposal) => proposal.speakerLabel)).size > 1) {
            return false;
        }
        if (arbitrationTurn.isCandidate()) {
            return true;
        }

        return proposals.every((proposal) => proposal.reason === SpeakerArbitrationReason.DialogueCoherence);
    }
}

Container.register(SpeakerArbitrationConsensus, () => new SpeakerArbitrationConsensus());
