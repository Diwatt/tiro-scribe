import { Container } from '@/Core/Container';
import type { LlmArbitrationRequest } from './Value/LlmArbitrationRequest';
import type { LlmArbitrationTurn } from './Value/LlmArbitrationTurn';
import type { SpeakerArbitrationDecision } from './Value/SpeakerArbitrationDecision';
import { SpeakerArbitrationReason } from './Value/SpeakerArbitrationDecision';
import type { SpeakerArbitrationSplitDecision } from './Value/SpeakerArbitrationSplitDecision';
import { SpeakerArbitrationVerdict } from './Value/SpeakerArbitrationVerdict';

/**
 * SpeakerArbitrationConsensus - the cross-group guard: the same turn may be
 * proposed by one, two or three overlapping groups. A candidate (acoustic
 * evidence) takes its relabel unless two groups contradict each other. A turn
 * the diarization trusted may only move on dialogue coherence, with every
 * proposing group in agreement. A split needs the same word index and the same
 * two speakers everywhere it is proposed, and a turn proposed both as a relabel
 * and as a split keeps the status quo.
 */
export class SpeakerArbitrationConsensus {
    public resolve(
        requests: readonly LlmArbitrationRequest[],
        decisions: readonly SpeakerArbitrationDecision[],
        splits: readonly SpeakerArbitrationSplitDecision[],
    ): SpeakerArbitrationVerdict {
        const relabelsByTurnId = this.getRelabelsByTurnId(decisions);
        const splitsByTurnId = this.getSplitsByTurnId(splits);
        const conflictedTurnIds = SpeakerArbitrationConsensus.getConflictedTurnIds(relabelsByTurnId, splitsByTurnId);
        const acceptedSplits = SpeakerArbitrationConsensus.getAcceptedSplits(splitsByTurnId, conflictedTurnIds);
        const acceptedDecisions = SpeakerArbitrationConsensus.getAcceptedDecisions(
            requests,
            relabelsByTurnId,
            new Set(acceptedSplits.map((split) => split.turnId)),
            conflictedTurnIds,
        );

        return new SpeakerArbitrationVerdict(acceptedDecisions, acceptedSplits);
    }

    /** A turn proposed both ways keeps the status quo: neither wins. */
    private static getConflictedTurnIds(
        relabelsByTurnId: ReadonlyMap<string, readonly SpeakerArbitrationDecision[]>,
        splitsByTurnId: ReadonlyMap<string, readonly SpeakerArbitrationSplitDecision[]>,
    ): ReadonlySet<string> {
        return new Set(
            [...splitsByTurnId.keys()].filter((turnId) => (relabelsByTurnId.get(turnId)?.length ?? 0) > 0),
        );
    }

    private static getAcceptedDecisions(
        requests: readonly LlmArbitrationRequest[],
        relabelsByTurnId: ReadonlyMap<string, readonly SpeakerArbitrationDecision[]>,
        splitTurnIds: ReadonlySet<string>,
        conflictedTurnIds: ReadonlySet<string>,
    ): readonly SpeakerArbitrationDecision[] {
        const accepted: SpeakerArbitrationDecision[] = [];
        for (const arbitrationTurn of SpeakerArbitrationConsensus.getDistinctTurnsOf(requests)) {
            const turnId = arbitrationTurn.turn.id;
            const proposals = relabelsByTurnId.get(turnId) ?? [];
            const proposal = proposals[0];
            if (
                proposal !== undefined &&
                !splitTurnIds.has(turnId) &&
                !conflictedTurnIds.has(turnId) &&
                SpeakerArbitrationConsensus.isRelabelAcceptable(arbitrationTurn, proposals) &&
                proposal.speakerLabel !== arbitrationTurn.turn.speakerLabel
            ) {
                accepted.push(proposal);
            }
        }

        return accepted;
    }

    private static getAcceptedSplits(
        splitsByTurnId: ReadonlyMap<string, readonly SpeakerArbitrationSplitDecision[]>,
        conflictedTurnIds: ReadonlySet<string>,
    ): readonly SpeakerArbitrationSplitDecision[] {
        const accepted: SpeakerArbitrationSplitDecision[] = [];
        for (const [turnId, proposals] of splitsByTurnId) {
            const proposal = proposals[0];
            if (proposal !== undefined && !conflictedTurnIds.has(turnId) && SpeakerArbitrationConsensus.isSplitUnanimous(proposals)) {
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

    private getRelabelsByTurnId(
        decisions: readonly SpeakerArbitrationDecision[],
    ): Map<string, readonly SpeakerArbitrationDecision[]> {
        const relabelsByTurnId = new Map<string, SpeakerArbitrationDecision[]>();
        for (const decision of decisions) {
            relabelsByTurnId.set(decision.turnId, [...(relabelsByTurnId.get(decision.turnId) ?? []), decision]);
        }

        return relabelsByTurnId;
    }

    private getSplitsByTurnId(
        splits: readonly SpeakerArbitrationSplitDecision[],
    ): Map<string, readonly SpeakerArbitrationSplitDecision[]> {
        const splitsByTurnId = new Map<string, SpeakerArbitrationSplitDecision[]>();
        for (const split of splits) {
            splitsByTurnId.set(split.turnId, [...(splitsByTurnId.get(split.turnId) ?? []), split]);
        }

        return splitsByTurnId;
    }

    private static isRelabelAcceptable(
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

    private static isSplitUnanimous(proposals: readonly SpeakerArbitrationSplitDecision[]): boolean {
        return (
            proposals.length > 0 &&
            new Set(
                proposals.map(
                    (proposal) =>
                        `${proposal.splitBeforeWord}|${proposal.firstSpeaker}|${proposal.secondSpeaker}`,
                ),
            ).size === 1
        );
    }
}

Container.register(SpeakerArbitrationConsensus, () => new SpeakerArbitrationConsensus());
