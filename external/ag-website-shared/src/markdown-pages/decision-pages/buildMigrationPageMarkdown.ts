import {
    COMPARISON_SECTIONS,
    FEATURE_STATUS,
    MIGRATION_SECTIONS,
    featureCellLabel,
    migrationPageName,
} from '@ag-website-shared/components/decision-pages/decisionPageText';
import type {
    DecisionPageSite,
    MigrationMappingCell,
    MigrationPageContent,
    RelatedPageGroup,
    RelatedPageLink,
} from '@ag-website-shared/components/decision-pages/types';
import { toAbsoluteUrl } from '@ag-website-shared/markdoc/toAbsoluteUrl';

import { resolveMarkdownLinks } from '../landing-pages/buildLandingPageMarkdown';
import { type SiteFrontmatterFields, buildMarkdownFrontmatter } from '../markdownFrontmatter';
import {
    faqMarkdown,
    heroMarkdown,
    joinBlocks,
    markdownTable,
    relatedMarkdown,
    sourcesMarkdown,
    tableCell,
} from './decisionPageMarkdown';
import { getStartedMarkdown } from './getStartedMarkdown';

export interface BuildMigrationPageMarkdownOptions {
    /** The same collection entry the migration page renders. */
    content: MigrationPageContent;
    /** Bound to `content.framework`, as the page's is. */
    site: DecisionPageSite;
    seeAlso: RelatedPageLink[];
    related: RelatedPageGroup[];
    /** Canonical origin, so links survive being read out of context. */
    siteRoot?: string;
    siteFrontmatter?: SiteFrontmatterFields;
}

/**
 * The markdown twin of a migration page. Walks the same content entry in the same order as
 * `MigrationPage.astro`, with the same section labels, so agents read what visitors see.
 */
export function buildMigrationPageMarkdown({
    content,
    site,
    seeAlso,
    related,
    siteRoot,
    siteFrontmatter,
}: BuildMigrationPageMarkdownOptions): string {
    const absolute = (url: string) => toAbsoluteUrl(site.resolveUrl(url), siteRoot);
    const markdoc = (text: string) => resolveMarkdownLinks(text, site.resolveUrl, siteRoot);
    const { competitor, mapping, beforeAfter } = content;
    const { productName } = site;

    const mappingCell = (value: MigrationMappingCell): string =>
        tableCell(`${FEATURE_STATUS[value.status].symbol} ${featureCellLabel(value)}: ${markdoc(value.api)}`);

    return joinBlocks([
        [
            buildMarkdownFrontmatter({
                ...siteFrontmatter,
                title: content.meta.title,
                description: content.meta.description,
            }),
        ],
        heroMarkdown({ hero: content.hero, lastUpdated: content.lastUpdated, site, absolute }),
        [
            `*${migrationPageName(competitor, productName)}*`,
            `## ${COMPARISON_SECTIONS.shortAnswer}`,
            markdoc(content.shortAnswer),
            ...(content.competitorFacts
                ? [
                      [
                          `- **${competitor.name} ${MIGRATION_SECTIONS.licence.toLowerCase()}**: ${markdoc(content.competitorFacts.licence)}`,
                          `- **${MIGRATION_SECTIONS.frameworks}**: ${markdoc(content.competitorFacts.frameworks)}`,
                      ].join('\n'),
                  ]
                : []),
            ...(seeAlso.length
                ? [
                      `${MIGRATION_SECTIONS.seeAlso}: ${seeAlso.map(({ title, url }) => `[${title}](${absolute(url)})`).join(', ')}`,
                  ]
                : []),
        ],
        [
            `## ${MIGRATION_SECTIONS.steps}`,
            content.steps.map(({ title, body }, index) => `${index + 1}. **${title}**: ${markdoc(body)}`).join('\n'),
        ],
        [
            `## ${MIGRATION_SECTIONS.mapping(competitor.name, productName)}`,
            markdoc(mapping.intro),
            markdownTable(
                [MIGRATION_SECTIONS.mappingConcept, competitor.name, productName],
                mapping.rows.map((row) => [
                    row.docsUrl ? `[${tableCell(row.concept)}](${absolute(row.docsUrl)})` : tableCell(row.concept),
                    mappingCell(row.competitor),
                    mappingCell(row.product),
                ])
            ),
        ],
        [
            `## ${MIGRATION_SECTIONS.beforeAfter}`,
            `### ${competitor.name}`,
            ['```' + beforeAfter.competitor.language, beforeAfter.competitor.code, '```'].join('\n'),
            `### ${productName}`,
            ['```' + beforeAfter.product.language, beforeAfter.product.code, '```'].join('\n'),
        ],
        faqMarkdown(content.faq, markdoc),
        getStartedMarkdown(site, absolute),
        relatedMarkdown(related, absolute),
        sourcesMarkdown(content),
    ]);
}
