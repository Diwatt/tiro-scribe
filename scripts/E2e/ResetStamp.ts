import { BuildStampFile } from './BuildStampFile.ts';

/** ResetStamp - restores the empty COMMIT constant of src/Core/BuildStamp.ts after a suite. */
class ResetStamp {
    public static run(): void {
        BuildStampFile.reset();
        console.log('[reset-stamp] COMMIT reset to empty');
    }
}

if (process.argv[1] === import.meta.filename) {
    ResetStamp.run();
}
