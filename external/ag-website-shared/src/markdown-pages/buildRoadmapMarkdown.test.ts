import { describe, expect, it } from 'vitest';

import { buildRoadmapMarkdown } from './buildRoadmapMarkdown';

const item = (id: string, q: number, year: number) => ({
    id,
    title: id,
    desc: '',
    why: '',
    q,
    year,
    status: 'planned',
    link: null,
});

const build = (items: ReturnType<typeof item>[]) =>
    buildRoadmapMarkdown({
        roadmapData: { lastUpdated: '2026-12-09', items },
        productName: 'AG Charts',
        resolveUrl: (url) => url,
    });

describe('buildRoadmapMarkdown', () => {
    it("labels quarter headings with the items' year", () => {
        const output = build([item('a', 1, 2027), item('b', 2, 2027)]);

        expect(output).toContain('## Q1 2027');
        expect(output).toContain('## Q2 2027');
        expect(output).not.toMatch(/## Q\d 2026/);
    });

    it('keeps the same quarter of different years apart', () => {
        const output = build([item('this-year', 4, 2026), item('next-year', 4, 2027)]);

        expect(output.indexOf('## Q4 2026')).toBeLessThan(output.indexOf('### this-year'));
        expect(output.indexOf('### this-year')).toBeLessThan(output.indexOf('## Q4 2027'));
        expect(output.indexOf('## Q4 2027')).toBeLessThan(output.indexOf('### next-year'));
    });
});
