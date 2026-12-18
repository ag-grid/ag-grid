import { getStartedCtas } from '@ag-website-shared/components/decision-pages/decisionPageCta';
import { COMPARISON_SECTIONS } from '@ag-website-shared/components/decision-pages/decisionPageText';
import type { DecisionPageSite } from '@ag-website-shared/components/decision-pages/types';

/** The get started panel as markdown, so every decision page twin closes on the same calls to action. */
export function getStartedMarkdown(
    site: Pick<DecisionPageSite, 'getStarted' | 'urls' | 'ctas'>,
    absolute: (url: string) => string
): string[] {
    return [
        `## ${COMPARISON_SECTIONS.getStarted}`,
        `### ${site.getStarted.heading}`,
        site.getStarted.body,
        getStartedCtas(site)
            .map(({ url, label }) => `- [${label}](${absolute(url)})`)
            .join('\n'),
    ];
}
