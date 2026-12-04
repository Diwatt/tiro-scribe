/**
 * E2eTarget - one device family the flows run against: the flows of its suite,
 * the session name of its runs and the flow `pnpm e2e:one` replays by default.
 * agent-device selects the device through the pin file of the target; the stamp,
 * golden and log guards of a run take its name as platform. A new target is one
 * more static entry here.
 */
export class E2eTarget {
    public static readonly ANDROID: E2eTarget = new E2eTarget(
        'android',
        'e2e/flows/*.ad',
        'tiro-e2e',
        'e2e/flows/a-extract-x10.ad',
    );
    public static readonly PIXEL: E2eTarget = new E2eTarget(
        'pixel',
        'e2e/flows/*.ad',
        'tiro-e2e-pixel',
        'e2e/flows/a-extract-x10.ad',
    );
    public static readonly IOS: E2eTarget = new E2eTarget(
        'ios',
        'e2e/flows/ios/*.ad',
        'tiro-e2e-ios',
        'e2e/flows/ios/a-complete-transcription.ad',
    );
    private static readonly ALL: readonly E2eTarget[] = [E2eTarget.ANDROID, E2eTarget.PIXEL, E2eTarget.IOS];

    public readonly defaultFlowPath: string;
    public readonly name: string;
    public readonly sessionName: string;
    public readonly suiteFlowPattern: string;

    private constructor(name: string, suiteFlowPattern: string, sessionName: string, defaultFlowPath: string) {
        this.name = name;
        this.suiteFlowPattern = suiteFlowPattern;
        this.sessionName = sessionName;
        this.defaultFlowPath = defaultFlowPath;
    }

    public static fromName(name: string): E2eTarget {
        const target = E2eTarget.ALL.find((candidate) => candidate.name === name);
        if (target === undefined) {
            throw new Error(`Unknown target '${name}'. Known targets: ${E2eTarget.ALL.map((candidate) => candidate.name).join(', ')}`);
        }

        return target;
    }

    public getDeviceConfigPath(): string {
        return `agent-device.${this.name}.json`;
    }
}
