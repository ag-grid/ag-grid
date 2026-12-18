import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

import { findInvalidCodeBlocks } from './codeHighlightChecker';

const INVALID = 'color:var(--color-code-deleted)';

const span = (style: string, text: string) => `<span style="${style}">${text}</span>`;

// The two shapes of highlighted block the sites build: the shared `Code` component's (Grid, Studio)
// and Markdoc's Shiki extension's (Charts' docs fences).
const MARKUPS = {
    'Code component': (language: string, tokens: string) =>
        `<pre class="code language-${language} _shikiPre_x"><code data-shiki=""><span class="line">${tokens}</span></code></pre>`,
    'Markdoc Shiki': (language: string, tokens: string) =>
        `<pre class="astro-code ag-docs code" style="background-color:var(--color-code-background)" tabindex="0" data-language="${language}"><code><span class="line">${tokens}</span></code></pre>`,
};

const roots: string[] = [];
const buildSite = (files: Record<string, string>) => {
    const root = mkdtempSync(join(tmpdir(), 'ag-code-highlight-'));
    roots.push(root);
    for (const [file, html] of Object.entries(files)) {
        mkdirSync(dirname(join(root, file)), { recursive: true });
        writeFileSync(join(root, file), `<html><body>${html}</body></html>`);
    }
    return root;
};

afterEach(() => {
    roots.splice(0).forEach((root) => rmSync(root, { recursive: true, force: true }));
});

describe.each(Object.entries(MARKUPS))('findInvalidCodeBlocks with %s markup', (_, codeBlock) => {
    it('reports a block with an invalid token, with the page, language and token text', () => {
        const root = buildSite({
            'vue-data-grid/page/index.html': codeBlock(
                'jsx',
                span('color:var(--color-code-tag)', 'ok') + span(INVALID, ':pivot-mode=&#x22;true&#x22;')
            ),
        });

        expect(findInvalidCodeBlocks(root)).toEqual([
            {
                path: join('vue-data-grid', 'page', 'index.html'),
                language: 'jsx',
                tokens: [':pivot-mode="true"'],
            },
        ]);
    });

    it('decodes entities in the reported token', () => {
        const root = buildSite({ 'index.html': codeBlock('ts', span(INVALID, '&#x3C;div&#x3E; &#x26;')) });

        expect(findInvalidCodeBlocks(root)[0].tokens).toEqual(['<div> &']);
    });

    it('accepts blocks that only use valid colours', () => {
        const root = buildSite({ 'index.html': codeBlock('ts', span('color:var(--color-code-tag)', 'const x = 1;')) });

        expect(findInvalidCodeBlocks(root)).toEqual([]);
    });

    it('ignores diff blocks, which colour removed lines the same way on purpose', () => {
        const root = buildSite({ 'index.html': codeBlock('diff', span(INVALID, '- removed')) });

        expect(findInvalidCodeBlocks(root)).toEqual([]);
    });

    it('ignores whitespace-only invalid tokens', () => {
        const root = buildSite({ 'index.html': codeBlock('ts', span(INVALID, '   ')) });

        expect(findInvalidCodeBlocks(root)).toEqual([]);
    });

    it('reports each block separately', () => {
        const root = buildSite({
            'index.html':
                codeBlock('ts', span(INVALID, 'a')) +
                codeBlock('ts', span('color:red', 'b')) +
                codeBlock('js', span(INVALID, 'c')),
        });

        expect(findInvalidCodeBlocks(root).map((block) => block.language)).toEqual(['ts', 'js']);
    });
});

describe('findInvalidCodeBlocks', () => {
    it('reports a block that names no language', () => {
        const root = buildSite({ 'index.html': `<pre><code>${span(INVALID, 'oops')}</code></pre>` });

        expect(findInvalidCodeBlocks(root)).toEqual([{ path: 'index.html', language: 'unknown', tokens: ['oops'] }]);
    });
});
