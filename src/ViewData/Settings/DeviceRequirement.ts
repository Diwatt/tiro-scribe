/** A hardware requirement compared with the current phone. */
export class DeviceRequirement {
    public constructor(
        public readonly name: string,
        public readonly required: string,
        public readonly actual: string,
        public readonly isMet: boolean,
    ) {}
}
