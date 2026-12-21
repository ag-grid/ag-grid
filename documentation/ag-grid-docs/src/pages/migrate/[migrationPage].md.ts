import { buildMigrationPageMarkdown } from '@ag-website-shared/markdown-pages/decision-pages/buildMigrationPageMarkdown';
import { DISABLE_MARKDOWN_DOCS, SITE_URL } from '@constants';
import { getDecisionPageCollections } from '@utils/decisionPageCollections';
import { gridDecisionSiteFor, migrationPagePaths } from '@utils/decisionPages';
import { gridSiteFrontmatter } from '@utils/markdown-pages/gridFrontmatter';

// Served at /migrate/<slug>.md, the markdown twin of each migration page, rendered from the same
// collection entry and links as the page.
export async function getStaticPaths() {
    if (DISABLE_MARKDOWN_DOCS) {
        return [];
    }

    return migrationPagePaths(await getDecisionPageCollections());
}

export function GET({ props }: { props: ReturnType<typeof migrationPagePaths>[number]['props'] }) {
    const markdown = buildMigrationPageMarkdown({
        content: props.content,
        site: gridDecisionSiteFor(props.content.framework),
        seeAlso: props.seeAlso,
        related: props.related,
        siteRoot: SITE_URL,
        siteFrontmatter: gridSiteFrontmatter({ siteRoot: SITE_URL }),
    });

    return new Response(markdown, {
        status: 200,
        headers: { 'Content-Type': 'text/markdown; charset=utf-8' },
    });
}
