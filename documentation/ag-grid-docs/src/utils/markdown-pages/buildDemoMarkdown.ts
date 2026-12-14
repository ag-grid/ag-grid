import type { RelatedPageLink } from '@ag-website-shared/components/decision-pages/types';
import { toAbsoluteUrl } from '@ag-website-shared/markdoc/toAbsoluteUrl';
import { type DemoName, demoContent } from '@components/demos/demoContent';
import { DEMO_USE_CASES_LABEL, VIDEO_TOUR_TEXT, VIDEO_TOUR_URL } from '@components/demos/demosData';
import { urlWithBaseUrl } from '@utils/urlWithBaseUrl';

import { buildGridFrontmatter } from './gridFrontmatter';

/** The demo page's links to the solution pages built on it, as one line; none when there are none. */
export function demoUseCasesMarkdown(solutions: RelatedPageLink[], siteRoot?: string): string[] {
    if (solutions.length === 0) {
        return [];
    }
    const links = solutions.map(({ title, url }) => `[${title}](${toAbsoluteUrl(urlWithBaseUrl(url), siteRoot)})`);
    return [`${DEMO_USE_CASES_LABEL}: ${links.join(', ')}`];
}

/**
 * Build the markdown twin of a standalone demo page (`/example-finance`, `/example-hr`,
 * `/example-inventory`). The demo itself is a live React grid with no markdown representation, so
 * the twin carries the page's copy and its links, and points at the source on GitHub — which is
 * the useful thing for an agent asked how the demo is built.
 */
export function buildDemoMarkdown({
    demo,
    solutions = [],
    siteRoot,
}: {
    demo: DemoName;
    /** The solution pages built on this demo, as the page lists them. */
    solutions?: RelatedPageLink[];
    siteRoot?: string;
}): string {
    const content = demoContent(demo);

    const document = [
        buildGridFrontmatter({
            pageUrl: content.href,
            siteRoot,
            title: content.seoTitle,
            description: content.seoDescription,
        }),
        `# ${content.seoH1}`,
        content.intro,
        'This page hosts a live, interactive AG Grid demo. The full source is on GitHub.',
        [
            `[See on GitHub](${content.githubUrl})`,
            `[View the demo](${toAbsoluteUrl(urlWithBaseUrl(content.href), siteRoot)})`,
            `[${VIDEO_TOUR_TEXT}](${VIDEO_TOUR_URL})`,
            `[Contact us](${toAbsoluteUrl(urlWithBaseUrl('/contact/'), siteRoot)})`,
        ].join(' | '),
        ...demoUseCasesMarkdown(solutions, siteRoot),
    ];

    return `${document.join('\n\n').trimEnd()}\n`;
}
