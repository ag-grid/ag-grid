import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { parseEnv } from 'util';

const DEFAULT_DEV_PORT = '4610';

// Highest precedence first: the first file naming `PORT` wins.
const ENV_FILES = [
    '../.env.dev.local',
    '../.env.local',
    '../.env.dev',
    '../.env',
    '../../../.env.dev.local',
    '../../../.env.local',
    '../../../.env.dev',
    '../../../.env',
];

/**
 * The port the docs dev server listens on: `PORT` from the shell, else from the same `.env*` files `yarn nx dev`
 * reads (a second server in a worktree sets its own in `.env.dev.local`), else the default.
 * Reads only `PORT`; the environment is left untouched.
 */
export function resolveDevPort(): string {
    if (process.env.PORT) {
        return process.env.PORT;
    }
    for (const file of ENV_FILES) {
        try {
            const port = parseEnv(readFileSync(fileURLToPath(new URL(file, import.meta.url)), 'utf8')).PORT;
            if (port) {
                return port;
            }
        } catch {
            // absent in a checkout that has not overridden anything
        }
    }
    return DEFAULT_DEV_PORT;
}
