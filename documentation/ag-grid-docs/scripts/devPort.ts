import { fileURLToPath } from 'url';

const DEFAULT_DEV_PORT = '4610';

// Highest precedence first: `process.loadEnvFile` never overrides a variable already set, so the first file naming `PORT` wins.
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
 */
export function resolveDevPort(): string {
    for (const file of ENV_FILES) {
        try {
            process.loadEnvFile(fileURLToPath(new URL(file, import.meta.url)));
        } catch {
            // absent in a checkout that has not overridden anything
        }
    }
    return process.env.PORT || DEFAULT_DEV_PORT;
}
