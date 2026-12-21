import type { DecisionPageSite, MigrationPageContent } from '@ag-website-shared/components/decision-pages/types';

import { buildMigrationPageMarkdown } from './buildMigrationPageMarkdown';

const CONTENT: MigrationPageContent = {
    meta: {
        title: 'Migrate from MUI X Data Grid to AG Grid | AG Grid',
        description: 'Move a MUI X Data Grid to AG Grid.',
        targetTerm: 'MUI X Data Grid to AG Grid',
    },
    analyticsPrefix: 'migrate-mui-x',
    lastUpdated: new Date('2026-11-30'),
    competitor: { name: 'MUI X Data Grid', shortName: 'MUI X', slug: 'mui-x', url: 'https://mui.com/x/' },
    framework: 'react',
    hero: { heading: 'Migrate from MUI X Data Grid to AG Grid', subHeading: 'Install steps and an API mapping.' },
    shortAnswer: 'Rename `rows` to `rowData`.',
    steps: [{ title: 'Install AG Grid', body: 'Follow [getting started](./getting-started/).' }],
    mapping: {
        intro: 'Each MUI X prop and its AG Grid equivalent.',
        rows: [
            {
                concept: 'Row data',
                docsUrl: './row-data/',
                competitor: {
                    status: 'yes',
                    plan: 'Free',
                    api: '`rows`',
                    sourceUrl: 'https://mui.com/x/api/data-grid/data-grid/',
                    checkedOn: new Date('2026-11-30'),
                },
                product: { status: 'yes', plan: 'Free', api: '`rowData`' },
            },
            {
                concept: 'Column pinning',
                competitor: {
                    status: 'yes',
                    plan: 'Pro',
                    api: '`pinnedColumns` or `left | right`',
                    sourceUrl: 'https://mui.com/x/react-data-grid/column-pinning/',
                    checkedOn: new Date('2026-11-29'),
                },
                product: { status: 'yes', plan: 'Free', api: "`pinned: 'left'`" },
            },
        ],
    },
    beforeAfter: {
        competitor: { language: 'tsx', code: '<DataGrid rows={rows} />' },
        product: { language: 'tsx', code: '<AgGridReact rowData={rowData} />' },
    },
    faq: [{ question: 'Can I migrate one grid at a time?', answer: 'Yes.' }],
    proseClaims: [
        {
            claim: 'MUI X column pinning needs the Pro plan.',
            sourceUrl: 'https://mui.com/x/react-data-grid/column-pinning/',
            checkedOn: new Date('2026-11-30'),
        },
    ],
};

const SITE: DecisionPageSite = {
    productName: 'AG Grid',
    productKey: 'grid',
    productLogo: '/images/ag-grid-logomark.svg',
    framework: 'react',
    resolveUrl: (url) => url.replace(/^\.\//, '/react-data-grid/'),
    urls: {
        home: '/',
        pricing: '/license-pricing/',
        getStarted: './getting-started/',
        demo: '/example/',
        trial: '/license-pricing/#trial',
    },
    getStarted: { heading: 'Try AG Grid with your own data', body: 'Start with AG Grid Community for free.' },
};

const build = (seeAlso = [{ title: 'AG Grid vs MUI X Data Grid', url: '/compare/ag-grid-vs-mui-x/' }]) =>
    buildMigrationPageMarkdown({
        content: CONTENT,
        site: SITE,
        seeAlso,
        related: [
            {
                name: 'Migration guides',
                links: [{ title: 'SlickGrid to AG Grid', url: '/migrate/slickgrid-to-ag-grid/' }],
            },
        ],
        siteRoot: 'https://www.ag-grid.com/',
    });

describe('buildMigrationPageMarkdown', () => {
    test('renders the page sections in page order, then the sources', () => {
        const headings = build()
            .split('\n')
            .filter((line) => line.startsWith('#'));

        expect(headings).toEqual([
            '# Migrate from MUI X Data Grid to AG Grid',
            '## The short answer',
            '## Step-by-step migration',
            '## MUI X Data Grid to AG Grid API mapping',
            '## Before and after',
            '### MUI X Data Grid',
            '### AG Grid',
            '## Frequently asked questions',
            '### Can I migrate one grid at a time?',
            '## Get started',
            '### Try AG Grid with your own data',
            '## Related pages',
            '### Migration guides',
            '## Sources',
        ]);
    });

    test('renders the mapping as a table with each side’s plan and API, escaping pipes', () => {
        expect(build()).toContain(
            [
                '| Concept | MUI X Data Grid | AG Grid |',
                '| --- | --- | --- |',
                '| [Row data](https://www.ag-grid.com/react-data-grid/row-data/) | ✓ Free: `rows` | ✓ Free: `rowData` |',
                "| Column pinning | ✓ Pro: `pinnedColumns` or `left \\| right` | ✓ Free: `pinned: 'left'` |",
            ].join('\n')
        );
    });

    test('links the matching comparison under the short answer, and leaves the line out when there is none', () => {
        expect(build()).toContain(
            'See also: [AG Grid vs MUI X Data Grid](https://www.ag-grid.com/compare/ag-grid-vs-mui-x/)'
        );
        expect(build([])).not.toContain('See also:');
    });

    test('lists the competitor facts under the short answer when the page has them', () => {
        const markdown = buildMigrationPageMarkdown({
            content: { ...CONTENT, competitorFacts: { licence: 'MIT', frameworks: 'React' } },
            site: SITE,
            seeAlso: [],
            related: [],
        });

        expect(markdown).toContain('- **MUI X Data Grid licence**: MIT\n- **Frameworks**: React');
        expect(build()).not.toContain('**Frameworks**');
    });

    test('lists each mapping and prose source once, with its oldest check', () => {
        const markdown = build();

        expect(markdown).toContain('- <https://mui.com/x/react-data-grid/column-pinning/> (checked 29 November 2026)');
        expect(markdown.match(/column-pinning\/>/g)).toHaveLength(1);
        expect(markdown).not.toContain('](./');
    });
});
