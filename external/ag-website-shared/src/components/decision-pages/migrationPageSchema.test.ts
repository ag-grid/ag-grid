import { listClaims } from './decisionPageSchema';
import { createMigrationPageSchema } from './migrationPageSchema';
import type { MigrationPageContent } from './types';

function validPage() {
    return {
        meta: {
            title: 'Migrate from MUI X Data Grid to AG Grid | AG Grid',
            description: 'Move a MUI X Data Grid to AG Grid.',
            targetTerm: 'MUI X Data Grid to AG Grid',
        },
        analyticsPrefix: 'migrate-mui-x',
        technicalReviewer: 'james',
        lastUpdated: '2026-11-30',
        competitor: { name: 'MUI X Data Grid', shortName: 'MUI X', slug: 'mui-x', url: 'https://mui.com/x/' },
        framework: 'react',
        hero: { heading: 'Migrate from MUI X Data Grid to AG Grid', subHeading: 'Install steps and an API mapping.' },
        shortAnswer: 'Rename `rows` to `rowData`.',
        steps: [{ title: 'Install AG Grid', body: 'Run `npm install ag-grid-react`.' }],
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
                        checkedOn: '2026-11-30',
                    },
                    product: { status: 'yes', plan: 'Free', api: '`rowData`' },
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
                checkedOn: '2026-11-30',
            },
        ],
    };
}

const schema = createMigrationPageSchema({ reviewerKeys: ['james'], now: new Date('2026-11-30') });

describe('createMigrationPageSchema', () => {
    test('accepts a page with its steps, sourced mapping, before-and-after code and prose claims', () => {
        expect(schema.safeParse(validPage()).error?.issues ?? []).toEqual([]);
    });

    test('rejects a mapping row whose competitor cell is unsourced', () => {
        const page = validPage();
        const { sourceUrl: _, ...unsourced } = page.mapping.rows[0].competitor;
        page.mapping.rows[0].competitor = unsourced as (typeof page.mapping.rows)[0]['competitor'];

        expect(schema.safeParse(page).error?.issues.map(({ path }) => path.join('.'))).toEqual([
            'mapping.rows.0.competitor.sourceUrl',
        ]);
    });

    test('lists the mapping rows among the claims due a re-check', () => {
        const content = schema.parse(validPage()) as MigrationPageContent;

        expect(listClaims(content).map(({ path }) => path)).toEqual(['mapping.rows.0.competitor', 'proseClaims.0']);
    });
});
