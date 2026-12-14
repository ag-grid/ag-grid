import type { DecisionHubCard, DecisionHubContent } from '@ag-website-shared/components/decision-pages/decisionHub';
import type { DecisionPageSite, RelatedPageGroup } from '@ag-website-shared/components/decision-pages/types';
import { toAbsoluteUrl } from '@ag-website-shared/markdoc/toAbsoluteUrl';

import { type SiteFrontmatterFields, buildMarkdownFrontmatter } from '../markdownFrontmatter';
import { relatedMarkdown } from './decisionPageMarkdown';
import { getStartedMarkdown } from './getStartedMarkdown';

/** The markdown twin of a cluster hub, listing the same cards and related pages in the same order as the page. */
export function buildDecisionHubMarkdown({
    hub,
    cards,
    related = [],
    site,
    siteRoot,
    siteFrontmatter,
}: {
    hub: DecisionHubContent;
    cards: DecisionHubCard[];
    related?: RelatedPageGroup[];
    site: Pick<DecisionPageSite, 'resolveUrl' | 'getStarted' | 'urls'>;
    siteRoot?: string;
    siteFrontmatter?: SiteFrontmatterFields;
}): string {
    const absolute = (url: string) => toAbsoluteUrl(site.resolveUrl(url), siteRoot);
    const blocks = [
        buildMarkdownFrontmatter({ ...siteFrontmatter, title: hub.title, description: hub.description }),
        `# ${hub.heading}`,
        hub.subHeading,
        `## ${hub.listHeading}`,
        cards.map(({ title, description, url }) => `- [${title}](${absolute(url)}): ${description}`).join('\n'),
        ...relatedMarkdown(related, absolute),
        ...getStartedMarkdown(site, absolute),
    ];
    return `${blocks.join('\n\n')}\n`;
}
