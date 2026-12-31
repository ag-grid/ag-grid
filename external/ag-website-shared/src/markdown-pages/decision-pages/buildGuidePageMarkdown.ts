import { isGuideTableGroupRow } from '@ag-website-shared/components/decision-pages/guideTable';
import type {
    DecisionPageSite,
    GuideBlock,
    GuidePageContent,
    RelatedPageGroup,
} from '@ag-website-shared/components/decision-pages/types';
import { toAbsoluteUrl } from '@ag-website-shared/markdoc/toAbsoluteUrl';

import { resolveMarkdownLinks } from '../landing-pages/buildLandingPageMarkdown';
import { type SiteFrontmatterFields, buildMarkdownFrontmatter } from '../markdownFrontmatter';
import {
    type Block,
    faqMarkdown,
    heroMarkdown,
    joinBlocks,
    markdownTable,
    relatedMarkdown,
    sourcesMarkdown,
    tableCell,
} from './decisionPageMarkdown';
import { getStartedMarkdown } from './getStartedMarkdown';

export interface BuildGuidePageMarkdownOptions {
    /** The same collection entry the guide page renders. */
    content: GuidePageContent;
    site: DecisionPageSite;
    related: RelatedPageGroup[];
    /** Canonical origin, so links survive being read out of context. */
    siteRoot?: string;
    siteFrontmatter?: SiteFrontmatterFields;
}

/**
 * A guide table as markdown. A row naming a group of rows becomes a bold row of its own, since a
 * markdown table cannot span columns.
 */
const tableMarkdown = (
    { columns, rows }: Extract<GuideBlock, { type: 'table' }>,
    markdoc: (text: string) => string
): string =>
    markdownTable(
        columns,
        rows.map((row) =>
            isGuideTableGroupRow(row)
                ? [`**${tableCell(row.group)}**`, ...columns.slice(1).map(() => '')]
                : row.cells.map((cell) => tableCell(markdoc(cell)))
        )
    );

const blockMarkdown = (block: GuideBlock, markdoc: (text: string) => string): string => {
    switch (block.type) {
        case 'answer':
        case 'text':
        case 'note':
            return markdoc(block.body);
        case 'subheading':
            return `### ${block.text}`;
        case 'table':
            return tableMarkdown(block, markdoc);
        case 'list':
            return block.items.map(({ title, body }) => `- ${title ? `**${title}** ` : ''}${markdoc(body)}`).join('\n');
        case 'split':
            return block.columns
                .map(({ heading, items }) =>
                    [`### ${heading}`, items.map((item) => `- ${markdoc(item)}`).join('\n')].join('\n\n')
                )
                .join('\n\n');
        case 'code':
            return block.listings.map(({ language, code }) => ['```' + language, code, '```'].join('\n')).join('\n\n');
    }
};

/**
 * The markdown twin of a guide page. Walks the same content entry in the same order as
 * `GuidePage.astro`, with the same section labels, so agents read what visitors see.
 */
export function buildGuidePageMarkdown({
    content,
    site,
    related,
    siteRoot,
    siteFrontmatter,
}: BuildGuidePageMarkdownOptions): string {
    const absolute = (url: string) => toAbsoluteUrl(site.resolveUrl(url), siteRoot);
    const markdoc = (text: string) => resolveMarkdownLinks(text, site.resolveUrl, siteRoot);

    return joinBlocks([
        [
            buildMarkdownFrontmatter({
                ...siteFrontmatter,
                title: content.meta.title,
                description: content.meta.description,
            }),
        ],
        heroMarkdown({ hero: content.hero, lastUpdated: content.lastUpdated, site, absolute }),
        ...content.sections.map(({ eyebrow, heading, blocks }): Block => [
            ...(eyebrow ? [`*${eyebrow}*`] : []),
            `## ${heading}`,
            ...blocks.map((block) => blockMarkdown(block, markdoc)),
        ]),
        faqMarkdown(content.faq, markdoc),
        getStartedMarkdown(site, absolute),
        relatedMarkdown(related, absolute),
        sourcesMarkdown(content, 'Facts on this page were checked against these sources:'),
    ]);
}
