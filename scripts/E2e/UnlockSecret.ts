import fs from 'node:fs';
import { parseEnv } from 'node:util';

/**
 * UnlockSecret - hands the unlock secret of the dev vault to agent-device:
 * AD_VAR_UNLOCK_SECRET is the only road from the git-ignored secrets file to the
 * ${UNLOCK_SECRET} variable of a flow. The value travels inside the environment
 * of the agent-device child only: never an argv, never a log.
 */
export class UnlockSecret {
    public static readonly DEVICE_VARIABLE = 'AD_VAR_UNLOCK_SECRET';
    public static readonly FILE_KEY = 'ARGENT_SECRET_DEV_UNLOCK';
    public static readonly FILE_PATH = '.agents/secrets.env';

    public static read(secretsFilePath: string): string {
        if (!fs.existsSync(secretsFilePath)) {
            throw new Error(`Secrets file not found: ${secretsFilePath}`);
        }
        const entries = parseEnv(fs.readFileSync(secretsFilePath, 'utf8')) as Record<string, string | undefined>;
        const secret = entries[UnlockSecret.FILE_KEY];
        if (!secret) {
            throw new Error(`${UnlockSecret.FILE_KEY} is missing from ${secretsFilePath}`);
        }

        return secret;
    }
}
