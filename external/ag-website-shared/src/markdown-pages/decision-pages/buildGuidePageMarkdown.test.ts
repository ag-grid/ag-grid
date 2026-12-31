import type { DecisionPageSite, GuidePageContent } from '@ag-website-shared/components/decision-pages/types';

import { buildGuidePageMarkdown } from './buildGuidePageMarkdown';

const CONTENT: GuidePageContent = {
    meta: {
        title: 'Embedded Analytics Pricing Models Explained | AG Studio',
        description: 'How embedded analytics is priced.',
        targetTerm: 'embedded analytics pricing',
    },
    analyticsPrefix: 'guide-embedded-analytics-pricing',
    lastUpdated: new Date('2026-12-01'),
    pageName: 'Embedded analytics pricing',
    hero: { heading: 'Embedded analytics pricing models', subHeading: 'Six ways vendors charge.' },
    heroMark: { first: 'Embedded analytics', separator: 'pricing models' },
    sections: [
        {
            id: 'models',
            eyebrow: 'Embedded analytics pricing',
            heading: 'The six pricing models',
            blocks: [
                { type: 'answer', body: 'Embedded analytics is priced by capacity, by user or by usage.' },
                {
                    type: 'table',
                    columns: ['Capacity', 'Pay as you go, a month'],
                    rowHeaders: true,
                    rows: [{ group: 'Microsoft Fabric F capacities' }, { cells: ['F2', '$262.80'] }],
                },
                { type: 'note', body: 'See [Power BI Embedded alternatives](/alternatives/power-bi-embedded/).' },
            ],
        },
        {
            id: 'which',
            heading: 'Reasons developers give for building or buying',
            blocks: [
                {
                    type: 'split',
                    columns: [
                        { heading: 'Reasons given for building', items: ['Control.'], highlight: true },
                        { heading: 'Reasons given for buying', items: ['No spare capacity.'] },
                    ],
                },
                { type: 'list', items: [{ title: 'Getting the data.', body: 'Your application fetches it.' }] },
            ],
        },
    ],
    faq: [{ question: 'How much does Power BI Embedded cost?', answer: 'It is priced by capacity.' }],
    proseClaims: [
        {
            claim: 'Fabric F2 is $262.80 a month.',
            sourceUrl: 'https://azure.microsoft.com/en-us/pricing/details/microsoft-fabric/',
            checkedOn: new Date('2026-12-01'),
        },
    ],
};

const SITE: DecisionPageSite = {
    productName: 'AG Studio',
    productKey: 'studio',
    productLogo: '/images/studio-logomark.svg',
    framework: 'react',
    resolveUrl: (url) => `/studio${url}`,
    urls: { home: '/', pricing: '/license-pricing/', getStarted: '/', demo: '/example/', trial: '/trial/' },
    getStarted: { heading: 'Try AG Studio with your own data', body: 'Install AG Studio from npm.' },
    ctas: {
        hero: [
            { action: 'trial', url: '/trial/', label: 'Start a 45-day free trial' },
            { action: 'overview', url: '/', label: 'Explore AG Studio' },
        ],
        getStarted: [
            { action: 'overview', url: '/', label: 'Explore AG Studio' },
            { action: 'trial', url: '/trial/', label: 'Start a free trial' },
        ],
    },
};

const build = () =>
    buildGuidePageMarkdown({
        content: CONTENT,
        site: SITE,
        related: [{ name: 'AG Studio guides', links: [{ title: 'Embedded analytics tools', url: '/tools/' }] }],
        siteRoot: 'https://www.ag-grid.com/',
    });

describe('buildGuidePageMarkdown', () => {
    test('renders the sections in page order, then the FAQ, get started, related pages and sources', () => {
        const headings = build()
            .split('\n')
            .filter((line) => line.startsWith('#'));

        expect(headings).toEqual([
            '# Embedded analytics pricing models',
            '## The six pricing models',
            '## Reasons developers give for building or buying',
            '### Reasons given for building',
            '### Reasons given for buying',
            '## Frequently asked questions',
            '### How much does Power BI Embedded cost?',
            '## Get started',
            '### Try AG Studio with your own data',
            '## Related pages',
            '### AG Studio guides',
            '## Sources',
        ]);
    });

    test('renders tables with group rows, titled list items and resolved links', () => {
        const markdown = build();

        expect(markdown).toContain(
            [
                '| Capacity | Pay as you go, a month |',
                '| --- | --- |',
                '| **Microsoft Fabric F capacities** |  |',
                '| F2 | $262.80 |',
            ].join('\n')
        );
        expect(markdown).toContain('- **Getting the data.** Your application fetches it.');
        expect(markdown).toContain(
            'See [Power BI Embedded alternatives](https://www.ag-grid.com/studio/alternatives/power-bi-embedded/).'
        );
    });

    test("uses the site's own calls to action in the hero and get started panel", () => {
        const markdown = build();

        expect(markdown).toContain(
            [
                '- [Start a 45-day free trial](https://www.ag-grid.com/studio/trial/)',
                '- [Explore AG Studio](https://www.ag-grid.com/studio/)',
            ].join('\n')
        );
        expect(markdown).toContain(
            [
                '- [Explore AG Studio](https://www.ag-grid.com/studio/)',
                '- [Start a free trial](https://www.ag-grid.com/studio/trial/)',
            ].join('\n')
        );
    });
});
