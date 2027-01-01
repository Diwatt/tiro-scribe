import * as fc from 'fast-check';
import type { AppLogger } from '@/Core/AppLogger';
import type { AppConfig } from '@/Core/AppConfig';
import { Container } from '@/Core/Container';
import { Database } from '@/Database/Database';
import { SqlCipherConnection } from '@/Database/SqlCipherConnection';
import { ErrorMessage, TiroScribeException, VaultAlreadyPresentException } from '@/Exception';
import type { Downloader } from '@/InferenceModel/Installation/Downloader';
import { Localization } from '@/Localization';
import { TherapistAccessStatus } from '@/Repository/TherapistRepository';
import {
    type BiometricKeyVault,
    type DatabaseKeyfileContent,
    type DatabaseKeyfileStore,
    type DeviceCompatibilityVerifier,
} from '@/Security';
import { EncryptedDatabaseKey } from '@/Security/EncryptedDatabaseKey';
import { ActivityBarState } from '@/ViewModel/Activity/ActivityBarState';
import type { DocumentExporter } from '@/ViewModel/Encounter/Export/DocumentExporter';
import { AppStartup, StartupState } from '@/ViewModel/Start/AppStartup';
import { ColdBootCollection } from '@/ViewModel/Start/Value/ColdBootCollection';
import { SessionEntry } from '@/ViewModel/Start/Value/SessionEntry';
import type { BrokenVaultState } from '@/ViewModel/Start/Recovery/BrokenVaultState';
import { VaultFileState, VaultFileStore } from '@/ViewModel/Start/VaultFileStore';

jest.mock('@/Database/Database', () => ({
    Database: { initialize: jest.fn() },
}));

jest.mock('@/Database/SqlCipherConnection', () => ({
    SqlCipherConnection: {
        exists: jest.fn(),
        deleteDatabaseFiles: jest.fn(),
    },
}));

const DATABASE_NAME = 'tiro-scribe.sqlite';
/** Executions of the whole property: the default file stays under a minute. */
const DEFAULT_RUNS = 200;
const NB_RUNS = Number(process.env.VAULT_LIFECYCLE_RUNS ?? DEFAULT_RUNS);

const makeLogger = (): AppLogger =>
    ({
        debug: (): void => undefined,
        error: (): void => undefined,
        info: (): void => undefined,
        warn: (): void => undefined,
    }) as unknown as AppLogger;

/** The process died between two disk mutations: every mutation it would issue fails. */
class SimulatedCrashException extends TiroScribeException {
    public constructor() {
        super('the process crashed between two disk mutations', 'SIMULATED_VAULT_CRASH');
    }
}

/** The code tried to create a database while vault files already existed. */
class OverwriteAttemptException extends TiroScribeException {
    public constructor() {
        super('a new database was opened over existing vault files', 'VAULT_OVERWRITE_ATTEMPT');
    }
}

/** Raised by the property on the first broken rule, naming the event that broke it. */
class VaultViolationException extends TiroScribeException {
    public constructor(violation: string) {
        super(violation, 'VAULT_VIOLATION');
    }
}

interface VaultDiskSnapshot {
    hasKeyfile: boolean;
    hasDatabase: boolean;
    hasBiometricKey: boolean;
}

enum VaultActionKind {
    CreateVault = 'create-vault',
    ResetVaultFiles = 'reset-vault-files',
    Boot = 'boot',
}

interface VaultAction {
    kind: VaultActionKind;
    crashAfter: number;
}

const startingDiskArbitrary: fc.Arbitrary<VaultDiskSnapshot> = fc.record({
    hasKeyfile: fc.boolean(),
    hasDatabase: fc.boolean(),
    hasBiometricKey: fc.boolean(),
});

const vaultActionArbitrary: fc.Arbitrary<VaultAction> = fc.record({
    kind: fc.constantFrom(VaultActionKind.CreateVault, VaultActionKind.ResetVaultFiles, VaultActionKind.Boot),
    crashAfter: fc.integer({ min: 0, max: 4 }),
});

const vaultSequenceArbitrary: fc.Arbitrary<readonly VaultAction[]> = fc.array(vaultActionArbitrary, {
    minLength: 1,
    maxLength: 10,
});

/** The vault files on a simulated disk, driven through the real VaultFileStore and
 * AppStartup by random operations, every one of them crashable at a fixed step. */
class VaultWorld {
    public readonly violations: string[] = [];

    private hasKeyfile = false;
    private hasDatabase = false;
    private hasBiometricKey = false;
    private isCrashed = false;
    private crashAfter: number | null = null;
    private completedMutations: string[] = [];
    private lastRefusal = false;
    private lastUnexpectedError: string | null = null;
    private lastClassification: VaultFileState | null = null;
    private lastStartupState: StartupState | null = null;
    private lastOrphanState: VaultFileState | null = null;
    private lastBootFailure: string | null = null;
    private readonly activityStatus = new ActivityBarState();
    private readonly logger = makeLogger();
    private readonly localization: Localization;

    private readonly keyfileDouble = {
        exists: async (): Promise<boolean> => this.hasKeyfile,
        read: async (): Promise<DatabaseKeyfileContent> => this.readKeyfile(),
        delete: async (): Promise<void> => this.eraseKeyfile(),
    };

    private readonly biometricDouble = {
        delete: async (): Promise<void> => this.eraseBiometricKey(),
    };

    public constructor() {
        this.localization = Container.get(Localization);
    }

    public setup(startingDisk: VaultDiskSnapshot): void {
        this.hasKeyfile = startingDisk.hasKeyfile;
        this.hasDatabase = startingDisk.hasDatabase;
        this.hasBiometricKey = startingDisk.hasKeyfile && startingDisk.hasBiometricKey;
        this.isCrashed = false;
        this.crashAfter = null;
        this.violations.length = 0;
        this.resetEventRecords();
    }

    public databaseExists(): boolean {
        return this.hasDatabase;
    }

    public eraseDatabase(): void {
        this.beforeMutation();
        this.hasDatabase = false;
        this.completedMutations.push('delete-database');
    }

    public createDatabase(): void {
        if (this.hasKeyfile || this.hasDatabase) {
            this.violations.push('R5: a new database was opened over existing vault files');
            throw new OverwriteAttemptException();
        }
        this.beforeMutation();
        this.hasDatabase = true;
        this.completedMutations.push('create-database');
    }

    public readKeyfile(): DatabaseKeyfileContent {
        const password = new EncryptedDatabaseKey('salt-password', 'encrypted-password');
        const recovery = new EncryptedDatabaseKey('salt-recovery', 'encrypted-recovery');
        if (!this.hasBiometricKey) {
            return { version: 1, slots: { password, recovery } };
        }

        return {
            version: 1,
            slots: { password, recovery, biometry: { alias: 'biometric-alias', encrypted: 'encrypted-biometry' } },
        };
    }

    public eraseKeyfile(): void {
        this.beforeMutation();
        this.hasKeyfile = false;
        this.completedMutations.push('delete-keyfile');
    }

    public eraseBiometricKey(): void {
        if (!this.hasBiometricKey) {
            return;
        }
        this.beforeMutation();
        this.hasBiometricKey = false;
        this.completedMutations.push('delete-biometric-key');
    }

    public async apply(action: VaultAction): Promise<void> {
        this.resetEventRecords();
        const before = this.snapshot();
        if (this.isCrashed && action.kind !== VaultActionKind.Boot) {
            return; // a dead process takes no other action
        }
        if (action.kind === VaultActionKind.Boot) {
            await this.boot(action.crashAfter);
        } else {
            await this.runOperation(action);
        }
        await this.assertSafety(action, before);
    }

    public assertNoViolation(context: string): void {
        const [violation] = this.violations;
        if (violation !== undefined) {
            throw new VaultViolationException(`${violation} (after ${context})`);
        }
    }

    /** A clean boot must land on a stable state: booting twice in a row yields the same one. */
    public async finish(): Promise<void> {
        await this.apply({ kind: VaultActionKind.Boot, crashAfter: 0 });
        const firstStartupState = this.lastStartupState;
        await this.apply({ kind: VaultActionKind.Boot, crashAfter: 0 });
        if (firstStartupState !== this.lastStartupState) {
            this.violations.push(
                `R5: booting twice did not converge (${String(firstStartupState)} then ${String(this.lastStartupState)})`,
            );
        }
        this.assertNoViolation('finish');
    }

    private beforeMutation(): void {
        if (this.isCrashed) {
            throw new SimulatedCrashException();
        }
        if (this.crashAfter === null) {
            return;
        }
        if (this.crashAfter > 0) {
            this.crashAfter -= 1;
            return;
        }
        this.crashAfter = null;
        this.isCrashed = true;
        throw new SimulatedCrashException();
    }

    private snapshot(): VaultDiskSnapshot {
        return { hasKeyfile: this.hasKeyfile, hasDatabase: this.hasDatabase, hasBiometricKey: this.hasBiometricKey };
    }

    private resetEventRecords(): void {
        this.completedMutations = [];
        this.lastRefusal = false;
        this.lastUnexpectedError = null;
        this.lastClassification = null;
        this.lastStartupState = null;
        this.lastOrphanState = null;
        this.lastBootFailure = null;
    }

    private createStore(): VaultFileStore {
        return new VaultFileStore(
            this.keyfileDouble as unknown as DatabaseKeyfileStore,
            { databaseName: DATABASE_NAME } as AppConfig,
            this.logger,
            this.biometricDouble as unknown as BiometricKeyVault,
            { excludeVaultFiles: async (): Promise<void> => undefined } as never,
        );
    }

    private createStartup(store: VaultFileStore): AppStartup {
        const orphanVaultReset = {
            markOrphanState: (state: VaultFileState): void => {
                this.lastOrphanState = state;
            },
            markBootAsFailed: (detail: string): void => {
                this.lastBootFailure = detail;
            },
        };

        return new AppStartup(
            StartupState.Booting,
            this.activityStatus,
            { download: (): never => { throw new Error('the speaker download is never reached'); } } as unknown as Downloader,
            this.localization,
            this.logger,
            new ColdBootCollection(
                { isCompatible: (): boolean => true } as unknown as DeviceCompatibilityVerifier,
                store,
                orphanVaultReset as unknown as BrokenVaultState,
                { sweepCache: (): void => undefined } as unknown as DocumentExporter,
            ),
            new SessionEntry(
                async (): Promise<TherapistAccessStatus> => TherapistAccessStatus.Active,
                (): void => undefined,
            ),
        );
    }

    private async runOperation(action: VaultAction): Promise<void> {
        this.crashAfter = action.crashAfter;
        const store = this.createStore();
        try {
            if (action.kind === VaultActionKind.CreateVault) {
                await store.createVault();
            } else {
                await store.resetVaultFiles();
            }
        } catch (error: unknown) {
            if (error instanceof VaultAlreadyPresentException) {
                this.lastRefusal = true;
            } else if (!(error instanceof SimulatedCrashException)) {
                this.lastUnexpectedError = ErrorMessage.describe(error);
            }
        }
        this.crashAfter = null;
    }

    private async boot(crashAfter: number): Promise<void> {
        this.isCrashed = false;
        this.crashAfter = crashAfter;
        const store = this.createStore();
        this.lastClassification = await store.getFileState();
        const startup = this.createStartup(store);
        try {
            await startup.start();
            this.lastStartupState = startup.state$.get();
        } catch (error: unknown) {
            this.violations.push(`R5: the boot threw ${ErrorMessage.describe(error)}`);
        }
        this.crashAfter = null;
    }

    private async assertSafety(action: VaultAction, before: VaultDiskSnapshot): Promise<void> {
        const post = await this.createStore().getFileState();
        if (!Object.values(VaultFileState).includes(post)) {
            this.violations.push(`R5: the disk classified into an unknown state ${String(post)}`);
        }
        if (action.kind === VaultActionKind.CreateVault) {
            this.assertCreateVault(before);
            return;
        }
        if (action.kind === VaultActionKind.ResetVaultFiles) {
            this.assertResetVaultFiles(before, post);
            return;
        }
        this.assertBoot(before, post);
    }

    private assertCreateVault(before: VaultDiskSnapshot): void {
        if (this.lastUnexpectedError !== null) {
            this.violations.push(`R5: createVault failed unexpectedly: ${this.lastUnexpectedError}`);
            return;
        }
        if (before.hasKeyfile || before.hasDatabase) {
            if (!this.lastRefusal || this.completedMutations.length > 0) {
                this.violations.push('R5: createVault touched an existing vault without confirmation');
            }
            return;
        }
        if (!this.lastRefusal && !this.isCrashed && !this.hasDatabase) {
            this.violations.push('R5: createVault returned on an empty disk without creating a database');
        }
    }

    private assertResetVaultFiles(before: VaultDiskSnapshot, post: VaultFileState): void {
        if (this.lastUnexpectedError !== null) {
            this.violations.push(`R5: resetVaultFiles failed unexpectedly: ${this.lastUnexpectedError}`);
            return;
        }
        // The keyfile goes after the database: an interrupted reset reads as a
        // KeyfileOrphan (user confirmation), never as SetupInterrupted which the
        // next boot wipes without asking.
        if (before.hasKeyfile && before.hasDatabase && post === VaultFileState.SetupInterrupted) {
            this.violations.push('R5: an interrupted reset left the disk as SetupInterrupted');
        }
    }

    private assertBoot(before: VaultDiskSnapshot, post: VaultFileState): void {
        if (this.lastClassification === null) {
            this.violations.push('R5: the boot did not classify the disk');
            return;
        }
        if (this.lastStartupState === null) {
            this.violations.push('R5: the boot never reached a startup state');
            return;
        }
        if (this.lastStartupState === StartupState.Booting) {
            this.violations.push('R5: the boot stayed blocked on its launch screen');
            return;
        }
        if (before.hasKeyfile && before.hasDatabase) {
            if (this.completedMutations.length > 0) {
                this.violations.push('R5: the boot touched a coherent vault without confirmation');
            }
            if (this.lastStartupState !== StartupState.Unlock) {
                this.violations.push(`R5: a coherent vault booted to ${this.lastStartupState} instead of Unlock`);
            }
            return;
        }
        if (before.hasKeyfile && !before.hasDatabase) {
            if (this.completedMutations.length > 0) {
                this.violations.push('R5: the boot touched a keyfile orphan without user confirmation');
            }
            if (this.lastStartupState !== StartupState.Recovery) {
                this.violations.push(`R5: a keyfile orphan booted to ${this.lastStartupState} instead of Recovery`);
            }
            if (this.lastOrphanState !== VaultFileState.KeyfileOrphan) {
                this.violations.push('R5: the recovery screen was not told which orphan it stands in');
            }
            return;
        }
        // Absent or SetupInterrupted: the empty vault is created; the keyfile is
        // written later by the onboarding finalize.
        if (this.lastStartupState === StartupState.Recovery) {
            if (!this.isCrashed) {
                this.violations.push('R5: the boot landed on Recovery without a crash or an orphan');
            }
            return;
        }
        if (this.lastStartupState !== StartupState.Ready && this.lastStartupState !== StartupState.Onboarding) {
            this.violations.push(`R5: a fresh vault booted to ${this.lastStartupState}`);
            return;
        }
        if (!this.hasDatabase || this.hasKeyfile) {
            this.violations.push('R5: a fresh boot did not leave the empty database ready for onboarding');
        }
        if (post !== VaultFileState.SetupInterrupted) {
            this.violations.push(`R5: a fresh boot left an unexpected disk state ${post}`);
        }
    }
}

describe('Vault lifecycle property', () => {
    let currentWorld: VaultWorld | null = null;

    beforeAll(() => {
        jest.mocked(SqlCipherConnection.exists).mockImplementation(async (): Promise<boolean> =>
            currentWorld !== null && currentWorld.databaseExists(),
        );
        jest.mocked(SqlCipherConnection.deleteDatabaseFiles).mockImplementation(async (): Promise<void> => {
            currentWorld?.eraseDatabase();
        });
        jest.mocked(Database.initialize).mockImplementation(async (): Promise<never> => {
            currentWorld?.createDatabase();

            return undefined as never;
        });
    });

    afterAll(() => {
        currentWorld = null;
    });

    const replay = async (startingDisk: VaultDiskSnapshot, actions: readonly VaultAction[]): Promise<void> => {
        const world = new VaultWorld();
        currentWorld = world;
        world.setup(startingDisk);
        for (const action of actions) {
            await world.apply(action);
            world.assertNoViolation(`${action.kind} (crash after ${action.crashAfter})`);
        }
        await world.finish();
    };

    it('keeps R5 through any vault file combination, crash point and restart', async () => {
        await fc.assert(
            fc.asyncProperty(
                startingDiskArbitrary,
                vaultSequenceArbitrary,
                async (startingDisk: VaultDiskSnapshot, actions: readonly VaultAction[]): Promise<void> => {
                    await replay(startingDisk, actions);
                },
            ),
            { numRuns: NB_RUNS },
        );
    }, 60_000);

    it('classifies every disk combination and every crash point into a known state, then restarts', async () => {
        const disks: readonly VaultDiskSnapshot[] = [
            { hasKeyfile: false, hasDatabase: false, hasBiometricKey: false },
            { hasKeyfile: false, hasDatabase: true, hasBiometricKey: false },
            { hasKeyfile: true, hasDatabase: false, hasBiometricKey: false },
            { hasKeyfile: true, hasDatabase: false, hasBiometricKey: true },
            { hasKeyfile: true, hasDatabase: true, hasBiometricKey: false },
            { hasKeyfile: true, hasDatabase: true, hasBiometricKey: true },
        ];
        for (const disk of disks) {
            for (const kind of [VaultActionKind.CreateVault, VaultActionKind.ResetVaultFiles]) {
                for (const crashAfter of [0, 1, 2, 3]) {
                    await replay(disk, [
                        { kind, crashAfter },
                        { kind: VaultActionKind.Boot, crashAfter: 0 },
                    ]);
                }
            }
        }
    });
});
