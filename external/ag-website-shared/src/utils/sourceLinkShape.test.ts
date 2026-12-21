import { describe, expect, it } from 'vitest';

import {
    type SourceLinkOptions,
    extractSourceLinks,
    getSourceLinkShapeIssues,
    isCheckedSourceFile,
} from './sourceLinkShape';

const hrefs = (text: string, file: string) => extractSourceLinks(text, file).map(({ href }) => href);
const rules = (text: string, file: string, options?: SourceLinkOptions) =>
    getSourceLinkShapeIssues(text, file, options).map(({ rule }) => rule);

describe('isCheckedSourceFile', () => {
    it.each(['src/pages/index.astro', 'src/components/Nav.tsx', 'src/content/faq.json', 'src/content/docs/a.mdoc'])(
        'checks %s',
        (file) => {
            expect(isCheckedSourceFile(file)).toBe(true);
        }
    );

    it.each([
        'src/utils/links.test.ts',
        'src/utils/pageRoutes.test-utils.ts',
        'testing/link-checker-baseline.json',
        'src/utils/internalLinkShape.ts',
        'src/htaccess/redirects.ts',
        'src/images/logo.svg',
    ])('skips %s', (file) => {
        expect(isCheckedSourceFile(file)).toBe(false);
    });
});

describe('extractSourceLinks', () => {
    it('finds href attributes, link-valued keys and absolute links with their positions', () => {
        const text = [
            '<a href="/charts/">Charts</a>',
            "const item = { ctaUrl: '/pricing' };",
            'See https://www.ag-grid.com/faq',
        ].join('\n');
        expect(extractSourceLinks(text, 'src/pages/index.astro')).toEqual([
            { line: 1, column: 10, href: '/charts/', slashAdded: false },
            { line: 2, column: 25, href: '/pricing', slashAdded: false },
            { line: 3, column: 5, href: 'https://www.ag-grid.com/faq', slashAdded: false },
        ]);
    });

    it.each([
        ['an external host', '<a href="https://example.com/a">'],
        ['an interpolated URL', 'const url = `https://www.ag-grid.com/${path}`;'],
        ['a base constant', "const SITE_BASE_URL = 'https://www.ag-grid.com';"],
        ['a base key', "{ siteBaseUrl: '/charts' }"],
        ['a key that holds no link', "{ path: '/charts' }"],
        ['a code comment', '// see https://ag-grid.com/charts'],
    ])('ignores %s', (_, text) => {
        expect(hrefs(text, 'src/components/Thing.tsx')).toEqual([]);
    });

    it('reads only quoted keys in JSON, not code samples inside string values', () => {
        const text = `{ "url": "/charts", "code": "$('#grid').jqGrid({\\n  url: '/api/orders',\\n})" }`;
        expect(hrefs(text, 'src/content/migrate/jqgrid.json')).toEqual(['/charts']);
    });

    it('strips trailing sentence punctuation', () => {
        expect(hrefs('Read https://www.ag-grid.com/charts/.', 'src/content/a.mdoc')).toEqual([
            'https://www.ag-grid.com/charts/',
        ]);
    });
});

describe('getSourceLinkShapeIssues', () => {
    it('reports every rule the built-site checker applies', () => {
        expect(rules('<a href="http://ag-grid.com/charts">', 'a.astro')).toEqual([
            'insecure-scheme',
            'redirecting-host',
            'missing-trailing-slash',
        ]);
        expect(rules('<a href="/charts//pricing/?utm_source=blog">', 'a.astro')).toEqual([
            'double-slash',
            'utm-parameters',
        ]);
    });

    it('trusts the markdoc link tag to add the trailing slash, but not plain markdown', () => {
        expect(rules('[Pricing](/pricing)', 'src/content/docs/a.mdoc')).toEqual([]);
        expect(rules('{ "answer": "See [Pricing](/pricing)" }', 'src/content/faq.json')).toEqual([]);
        expect(rules('[Pricing](/pricing)', 'src/content/blog/a.md')).toEqual(['missing-trailing-slash']);
    });

    it.each(['[Pricing](/pricing#plans)', '[Pricing](/pricing?a=1)', '[Rows](./row-data#sorting)'])(
        'checks the slash on markdoc link %s unless the site adds it before the query or fragment',
        (text) => {
            expect(rules(text, 'src/content/docs/a.mdoc')).toEqual(['missing-trailing-slash']);
            expect(rules(text, 'src/content/docs/a.mdoc', { slashBeforeSuffix: true })).toEqual([]);
        }
    );

    it('still reports UTM parameters when the site adds the slash before the query', () => {
        const options = { slashBeforeSuffix: true };
        expect(rules('[Pricing](/pricing?utm_source=x)', 'src/content/docs/a.mdoc', options)).toEqual([
            'utm-parameters',
        ]);
    });

    it('checks markdoc framework links as root links, and reports them as written', () => {
        expect(getSourceLinkShapeIssues('[Rows](./row-data/?utm_source=x)', 'src/content/docs/a.mdoc')).toMatchObject([
            { rule: 'utm-parameters', href: './row-data/?utm_source=x' },
        ]);
        expect(rules('[Rows](./row-data//sorting/)', 'src/content/docs/a.mdoc')).toEqual(['double-slash']);
        expect(rules('[Rows](./row-data)', 'src/content/docs/a.mdoc')).toEqual([]);
        expect(hrefs('[Notes](./notes?utm_source=x)', 'README.md')).toEqual([]);
    });

    it('reads hrefs whose quotes are escaped inside a JSON string', () => {
        expect(rules('{ "body": "<a href=\\"/pricing\\">Pricing</a>" }', 'src/content/about.json')).toEqual([
            'missing-trailing-slash',
        ]);
        expect(rules('{ "body": "<a href=\\"/pricing/\\">Pricing</a>" }', 'src/content/about.json')).toEqual([]);
    });

    it('decodes encoded ampersands before reading the query, and reports the link as written', () => {
        const [issue] = getSourceLinkShapeIssues('<a href="/pricing/?a=1&amp;utm_medium=x">', 'a.astro');
        expect(issue).toMatchObject({ rule: 'utm-parameters', href: '/pricing/?a=1&amp;utm_medium=x' });
        expect(issue.message).toContain('/pricing/?a=1&amp;utm_medium=x');
    });

    it('reports nothing for links already in their final form', () => {
        expect(getSourceLinkShapeIssues('<a href="/charts/#axes">\n<a href="/favicon.ico">', 'a.astro')).toEqual([]);
    });
});
