import { buildRoadmapMarkdown } from '@ag-website-shared/markdown-pages/buildRoadmapMarkdown';
import { DISABLE_MARKDOWN_DOCS, SITE_URL } from '@constants';
import { GRID_PRODUCT_NAME, gridSiteFrontmatter } from '@utils/markdown-pages/gridFrontmatter';
import { urlWithPrefix } from '@utils/urlWithPrefix';

import roadmapData from '../../public/roadmap/roadmap.json';

// Served at /roadmap.md — a markdown twin of the /roadmap page for LLMs, built from the same
// roadmap.json the page renders. Content-negotiates from the HTML URL on Accept: text/markdown
// (see the SE-80 rules in htaccessRules.ts).
export function GET() {
    if (DISABLE_MARKDOWN_DOCS) {
        return new Response(null, { status: 404 });
    }

    const output = buildRoadmapMarkdown({
        roadmapData,
        productName: GRID_PRODUCT_NAME,
        siteRoot: SITE_URL,
        siteFrontmatter: gridSiteFrontmatter({ pageUrl: '/roadmap/', siteRoot: SITE_URL }),
        // The page is framework-agnostic; resolve its framework-prefixed links against a single
        // framework, matching the other markdown twins (homepage, license-pricing).
        resolveUrl: (url) => urlWithPrefix({ framework: 'javascript', url }),
    });

    return new Response(output, {
        status: 200,
        headers: { 'Content-Type': 'text/markdown; charset=utf-8' },
    });
}
