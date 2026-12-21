import type { AstroIntegration } from 'astro';
import { fileURLToPath } from 'node:url';

import { codeHighlightChecker } from '../src/utils/codeHighlightChecker';

export default function createPlugin({ include }: { include: boolean }): AstroIntegration {
    return {
        name: 'ag-code-highlight-checker',
        hooks: {
            'astro:build:done': async ({ dir, logger }) => {
                if (include) {
                    codeHighlightChecker({ buildDir: fileURLToPath(dir), logger });
                }
            },
        },
    };
}
