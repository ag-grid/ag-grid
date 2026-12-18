import type { AstroIntegrationLogger } from 'astro';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';

// The docs theme paints Shiki's `invalid` scope with this colour, so a token in it is code the grammar
// rejects: usually a snippet labelled with the wrong language, or placeholder text like `...other props`.
const INVALID_TOKEN_COLOUR = 'var(--color-code-deleted)';
// A diff colours its removed lines in the same colour on purpose.
const IGNORED_LANGUAGES = new Set(['diff']);

const CODE_BLOCK = /<pre\b([^>]*)>([\s\S]*?)<\/pre>/g;
// The shared `Code` component names the language in a `language-x` class, Markdoc's Shiki extension
// (Charts' docs fences) in `data-language="x"`.
const LANGUAGE = /\bclass="[^"]*\blanguage-([\w-]+)|\bdata-language="([\w-]+)"/;
const INVALID_TOKEN = new RegExp(`<span style="color:${escapeRegExp(INVALID_TOKEN_COLOUR)}[^"]*">([^<]*)</span>`, 'g');

export type InvalidCodeBlock = {
    path: string;
    language: string;
    /** The first invalid tokens in the block, enough to find it in the page. */
    tokens: string[];
};

function escapeRegExp(text: string) {
    return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const NAMED_ENTITIES: Record<string, string> = { lt: '<', gt: '>', quot: '"', amp: '&' };

function decodeEntities(text: string) {
    return text.replace(/&(?:#x([0-9a-f]+)|#(\d+)|(\w+));/gi, (entity, hex, decimal, name) => {
        if (hex || decimal) {
            return String.fromCodePoint(hex ? parseInt(hex, 16) : parseInt(decimal, 10));
        }
        return NAMED_ENTITIES[name] ?? entity;
    });
}

export function findInvalidCodeBlocks(buildDir: string): InvalidCodeBlock[] {
    const htmlFiles = (readdirSync(buildDir, { recursive: true }) as string[]).filter((file) => file.endsWith('.html'));

    return htmlFiles
        .flatMap((file) => {
            const html = readFileSync(path.join(buildDir, file), 'utf8');
            const blocks: InvalidCodeBlock[] = [];
            for (const [, attributes, code] of html.matchAll(CODE_BLOCK)) {
                const [, classLanguage, dataLanguage] = LANGUAGE.exec(attributes) ?? [];
                const language = classLanguage ?? dataLanguage ?? 'unknown';
                if (IGNORED_LANGUAGES.has(language)) {
                    continue;
                }
                const tokens = [...code.matchAll(INVALID_TOKEN)].map(([, text]) => decodeEntities(text).trim());
                if (tokens.some(Boolean)) {
                    blocks.push({ path: file, language, tokens: tokens.filter(Boolean).slice(0, 3) });
                }
            }
            return blocks;
        })
        .sort((a, b) => a.path.localeCompare(b.path));
}

export function codeHighlightChecker({ buildDir, logger }: { buildDir: string; logger: AstroIntegrationLogger }) {
    const blocks = findInvalidCodeBlocks(buildDir);

    if (blocks.length) {
        const details = blocks
            .map(
                ({ path, language, tokens }) =>
                    `  ${path} [${language}]: ${tokens.map((t) => JSON.stringify(t)).join(', ')}`
            )
            .join('\n');
        throw new Error(
            `Code block(s) highlight as invalid, shown in red. Fix the snippet or give it the right language:\n${details}`
        );
    }

    logger.info('Code highlight checker: no code blocks highlight as invalid.');
}
