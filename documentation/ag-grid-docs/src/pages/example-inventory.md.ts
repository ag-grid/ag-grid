import { demoContent } from '@components/demos/demoContent';
import { DISABLE_MARKDOWN_DOCS, SITE_URL } from '@constants';
import { getDecisionPageCollections } from '@utils/decisionPageCollections';
import { solutionLinksForDemo } from '@utils/decisionPages';
import { buildDemoMarkdown } from '@utils/markdown-pages/buildDemoMarkdown';

// Served at /example-inventory.md — a markdown twin of the inventory demo page, built from the same
// shared copy the page renders. Content-negotiates from the HTML URL on Accept: text/markdown
// (see the SE-80 rules in htaccessRules.ts).
export async function GET() {
    if (DISABLE_MARKDOWN_DOCS) {
        return new Response(null, { status: 404 });
    }
    return new Response(
        buildDemoMarkdown({
            demo: 'inventory',
            solutions: solutionLinksForDemo(await getDecisionPageCollections(), demoContent('inventory').href),
            siteRoot: SITE_URL,
        }),
        {
            status: 200,
            headers: { 'Content-Type': 'text/markdown; charset=utf-8' },
        }
    );
}
