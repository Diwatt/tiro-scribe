/** The two active clusters chosen for the next merge and their distance. */
export class ClusterMergePair {
    public constructor(
        public readonly firstCluster: number,
        public readonly secondCluster: number,
        public readonly distance: number,
    ) {}
}
