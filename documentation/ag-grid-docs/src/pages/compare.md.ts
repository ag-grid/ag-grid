import { sortHubCards } from '@ag-website-shared/components/decision-pages/decisionHub';
import { buildDecisionHubMarkdown } from '@ag-website-shared/markdown-pages/decision-pages/buildDecisionHubMarkdown';
import { DISABLE_MARKDOWN_DOCS, SITE_URL } from '@constants';
import { getDecisionPageCollections } from '@utils/decisionPageCollections';
import {
    COMPARE_HUB,
    COMPARE_HUB_LINK,
    GRID_DECISION_SITE,
    compareHubCard,
    hubRelatedPages,
} from '@utils/decisionPages';
import { gridSiteFrontmatter } from '@utils/markdown-pages/gridFrontmatter';

// Served at /compare.md, the markdown twin of the /compare/ hub.
export async function GET() {
    if (DISABLE_MARKDOWN_DOCS) {
        return new Response(null, { status: 404 });
    }

    const collections = await getDecisionPageCollections();
    const entries = collections.comparePages;
    const markdown = buildDecisionHubMarkdown({
        hub: COMPARE_HUB,
        cards: sortHubCards(entries.map(({ id, data }) => compareHubCard(id, data))),
        related: hubRelatedPages(collections, COMPARE_HUB_LINK),
        site: GRID_DECISION_SITE,
        siteRoot: SITE_URL,
        siteFrontmatter: gridSiteFrontmatter({ siteRoot: SITE_URL }),
    });

    return new Response(markdown, {
        status: 200,
        headers: { 'Content-Type': 'text/markdown; charset=utf-8' },
    });
}
