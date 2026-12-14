import type { DecisionHubCard, DecisionHubContent } from '@ag-website-shared/components/decision-pages/decisionHub';
import { COMPARISON_SECTIONS } from '@ag-website-shared/components/decision-pages/decisionPageText';
import type { DecisionPageSite } from '@ag-website-shared/components/decision-pages/types';
import { toAbsoluteUrl } from '@ag-website-shared/markdoc/toAbsoluteUrl';

import { type SiteFrontmatterFields, buildMarkdownFrontmatter } from '../markdownFrontmatter';
import { getStartedMarkdown } from './getStartedMarkdown';

/** The markdown twin of a cluster hub, listing the same cards and related hubs in the same order as the page. */
export function buildDecisionHubMarkdown({
    hub,
    cards,
    relatedHubs = [],
    site,
    siteRoot,
    siteFrontmatter,
}: {
    hub: DecisionHubContent;
    cards: DecisionHubCard[];
    relatedHubs?: DecisionHubCard[];
    site: Pick<DecisionPageSite, 'resolveUrl' | 'getStarted' | 'urls'>;
    siteRoot?: string;
    siteFrontmatter?: SiteFrontmatterFields;
}): string {
    const absolute = (url: string) => toAbsoluteUrl(site.resolveUrl(url), siteRoot);
    const cardList = (list: DecisionHubCard[]) =>
        list.map(({ title, description, url }) => `- [${title}](${absolute(url)}): ${description}`).join('\n');
    const blocks = [
        buildMarkdownFrontmatter({ ...siteFrontmatter, title: hub.title, description: hub.description }),
        `# ${hub.heading}`,
        hub.subHeading,
        `## ${hub.listHeading}`,
        cardList(cards),
        ...(relatedHubs.length > 0 ? [`## ${COMPARISON_SECTIONS.related}`, cardList(relatedHubs)] : []),
        ...getStartedMarkdown(site, absolute),
    ];
    return `${blocks.join('\n\n')}\n`;
}
