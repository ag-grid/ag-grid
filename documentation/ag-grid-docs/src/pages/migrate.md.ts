import { buildDecisionHubMarkdown } from '@ag-website-shared/markdown-pages/decision-pages/buildDecisionHubMarkdown';
import { DISABLE_MARKDOWN_DOCS, SITE_URL } from '@constants';
import { getDecisionPageCollections } from '@utils/decisionPageCollections';
import {
    GRID_DECISION_SITE,
    MIGRATE_HUB,
    MIGRATE_HUB_LINK,
    hubRelatedPages,
    migrateHubCards,
} from '@utils/decisionPages';
import { gridSiteFrontmatter } from '@utils/markdown-pages/gridFrontmatter';

// Served at /migrate.md, the markdown twin of the /migrate/ hub.
export async function GET() {
    if (DISABLE_MARKDOWN_DOCS) {
        return new Response(null, { status: 404 });
    }

    const collections = await getDecisionPageCollections();
    const markdown = buildDecisionHubMarkdown({
        hub: MIGRATE_HUB,
        cards: migrateHubCards(collections),
        related: hubRelatedPages(collections, MIGRATE_HUB_LINK),
        site: GRID_DECISION_SITE,
        siteRoot: SITE_URL,
        siteFrontmatter: gridSiteFrontmatter({ siteRoot: SITE_URL }),
    });

    return new Response(markdown, {
        status: 200,
        headers: { 'Content-Type': 'text/markdown; charset=utf-8' },
    });
}
