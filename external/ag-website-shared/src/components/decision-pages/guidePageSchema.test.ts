import { createGuidePageSchema } from './guidePageSchema';

function validPage() {
    return {
        meta: {
            title: 'Power BI Embedded Alternatives | AG Studio',
            description: 'How Power BI Embedded compares with AG Studio.',
            targetTerm: 'power bi embedded alternatives',
            monthlySearches: 50,
        },
        analyticsPrefix: 'guide-power-bi-embedded-alternatives',
        lastUpdated: '2026-12-01',
        pageName: 'Power BI Embedded alternatives',
        hero: {
            heading: 'Power BI Embedded alternatives',
            subHeading: 'Power BI Embedded puts a BI tool in your product.',
        },
        heroMark: { first: 'Power BI Embedded', separator: 'alternative', second: 'AG Studio' },
        competitor: {
            name: 'Power BI Embedded',
            slug: 'power-bi-embedded',
            url: 'https://azure.microsoft.com/en-us/products/power-bi-embedded',
        },
        sections: [
            {
                id: 'summary',
                eyebrow: 'Power BI Embedded alternatives',
                heading: 'The short answer',
                blocks: [{ type: 'answer', body: 'AG Studio is an alternative when you want components.' }],
            },
            {
                id: 'compare',
                heading: 'AG Studio and Power BI Embedded compared',
                blocks: [
                    {
                        type: 'table',
                        columns: ['', 'AG Studio', 'Power BI Embedded'],
                        rowHeaders: true,
                        highlightColumn: 1,
                        rows: [{ group: 'Embedding' }, { cells: ['How it embeds', 'Components', 'An iframe'] }],
                    },
                    { type: 'note', body: 'Checked 1 December 2026.' },
                ],
            },
        ],
        faq: [{ question: 'Does Power BI Embedded use an iframe?', answer: 'Yes.' }],
        proseClaims: [
            {
                claim: 'The powerbi-client library embeds reports in an iframe.',
                sourceUrl: 'https://learn.microsoft.com/en-us/javascript/api/overview/powerbi/',
                checkedOn: '2026-12-01',
            },
        ],
    };
}

const schema = createGuidePageSchema({ reviewerKeys: ['james'], now: new Date('2026-12-03') });

const issuePaths = (page: unknown) =>
    schema.safeParse(page).error?.issues.map(({ path, message }) => `${path.join('.')}: ${message}`) ?? [];

describe('createGuidePageSchema', () => {
    test('accepts a page built from sections of blocks, with sourced claims', () => {
        expect(issuePaths(validPage())).toEqual([]);
    });

    test('rejects a table row or highlight that does not fit the columns', () => {
        const page = validPage();
        page.sections[1].blocks[0] = {
            type: 'table',
            columns: ['', 'AG Studio', 'Power BI Embedded'],
            rowHeaders: true,
            highlightColumn: 3,
            rows: [{ cells: ['How it embeds', 'Components'] }],
        };

        expect(issuePaths(page)).toEqual([
            'sections.1.blocks.0.rows.0.cells: Give each row one cell per column: 3, not 2',
            "sections.1.blocks.0.highlightColumn: highlightColumn 3 is past the table's last column",
        ]);
    });

    test('rejects two sections with the same id', () => {
        const page = validPage();
        page.sections[1].id = 'summary';

        expect(issuePaths(page)).toEqual(['sections: Give each section its own id']);
    });
});
