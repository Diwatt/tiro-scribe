import path from 'node:path';
import { HeavyTask } from './HeavyTask.ts';

/**
 * AndroidReleaseProof - proves the release variant stays healthy with the
 * synthetic microphone compiled in: it assembles the release AAR and runs the
 * unit tests of the gate suite. AGP 9 no longer creates a release unit-test
 * variant, so the refusal itself cannot be executed on the release variant;
 * the gates read the app's FLAG_DEBUGGABLE and the tests flip that flag
 * explicitly, which makes them variant-independent by construction - a red
 * gate test means a release app wires the fake microphone.
 */
class AndroidReleaseProof {
    private static readonly GRADLE_TASKS = [
        ':secure-recorder:assembleRelease',
        ':secure-recorder:testDebugUnitTest',
    ];
    private static readonly GRADLE_MEMORY_PERCENT = 40;

    public async run(): Promise<void> {
        const status = await new HeavyTask('android-release-proof', AndroidReleaseProof.GRADLE_MEMORY_PERCENT).run(() =>
            HeavyTask.exec('./gradlew', [...AndroidReleaseProof.GRADLE_TASKS, '--console=plain'], {
                cwd: path.join(import.meta.dirname, '..', 'android'),
            }),
        );
        if (status !== 0) {
            throw new Error(`Release proof tasks failed with status ${status}`);
        }
        console.log('✅ Release proof OK: the release variant compiles and the synthetic-microphone gates hold (gate suite green)');
    }
}

if (process.argv[1] === import.meta.filename) {
    new AndroidReleaseProof()
        .run()
        .then(() => process.exit(0))
        .catch((error: Error) => {
            console.error(error.message);
            process.exit(1);
        });
}
