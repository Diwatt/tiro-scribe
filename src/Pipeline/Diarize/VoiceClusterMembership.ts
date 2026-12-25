import type { ClusterMergePair } from './Value/ClusterMergePair';

/** The active clusters: their sizes, active flags, merge parents and the final
 * two-voice side projection onto the original phrase order. */
export class VoiceClusterMembership {
    private constructor(
        private readonly sizes: number[],
        private readonly active: boolean[],
        private readonly parents: number[],
        private nbActive: number,
    ) {}

    public static fromNbSlots(nbSlots: number): VoiceClusterMembership {
        const sizes = new Array<number>(nbSlots).fill(1);
        const active = new Array<boolean>(nbSlots).fill(true);
        const parents = Array.from({ length: nbSlots }, (_, slot) => slot);

        return new VoiceClusterMembership(sizes, active, parents, nbSlots);
    }

    public applyMerge(pair: ClusterMergePair): void {
        const first = pair.firstCluster;
        const second = pair.secondCluster;
        this.sizes[first] += this.sizes[second];
        this.sizes[second] = 0;
        this.active[second] = false;
        this.parents[second] = first;
        this.nbActive -= 1;
    }

    public getClusterSides(): number[] {
        const sides = new Array<number>(this.sizes.length).fill(0);
        const secondRoot = this.getActiveSlots()[1];
        if (secondRoot === undefined) {
            return sides;
        }
        for (let leaf = 0; leaf < this.sizes.length; leaf += 1) {
            if (this.findRoot(leaf) === secondRoot) {
                sides[leaf] = 1;
            }
        }

        return sides;
    }

    public getNbActiveClusters(): number {
        return this.nbActive;
    }

    public getSizeOf(slot: number): number {
        return this.sizes[slot];
    }

    public isActive(slot: number): boolean {
        return this.active[slot];
    }

    private findRoot(leaf: number): number {
        let root = leaf;
        while (this.parents[root] !== root) {
            root = this.parents[root];
        }
        let current = leaf;
        while (this.parents[current] !== root) {
            const next = this.parents[current];
            this.parents[current] = root;
            current = next;
        }

        return root;
    }

    private getActiveSlots(): number[] {
        return this.active.map((isActive, slot) => (isActive ? slot : -1)).filter((slot) => slot >= 0);
    }
}
