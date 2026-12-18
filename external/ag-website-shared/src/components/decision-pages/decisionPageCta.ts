import { GET_STARTED_CTAS, HERO_CTAS } from './decisionPageText';
import type { DecisionPageCta, DecisionPageSite } from './types';

/** `overview` is the product's home page, for a site whose calls to action lead there. */
export type DecisionPageCtaAction = 'get-started' | 'demo' | 'trial' | 'pricing' | 'overview';

export type DecisionPageCtaPlacement = 'hero' | 'get-started' | 'pricing' | 'choose-if';

/**
 * Attributes for a decision page CTA. The id follows `{product}-{action}-{placement}` and the
 * same parts are exposed as `data-cta-*` attributes, so a Tag Manager trigger can match on
 * either without depending on the copy. The class adds the page's Plausible tagged event.
 */
export function ctaAttributes({
    site,
    analyticsPrefix,
    action,
    placement,
}: {
    site: Pick<DecisionPageSite, 'productKey'>;
    analyticsPrefix: string;
    action: DecisionPageCtaAction;
    placement: DecisionPageCtaPlacement;
}) {
    return {
        /** Spread onto the link element. */
        attributes: {
            id: `${site.productKey}-${action}-${placement}`,
            'data-cta-product': site.productKey,
            'data-cta-action': action,
            'data-cta-placement': placement,
        },
        analyticsClass: `plausible-event-name=${analyticsPrefix}-${action}-${placement}`,
    };
}

/** The hero's two calls to action: the site's own, or the docs and the demo, `demoUrl` when the page has its own. */
export const heroCtas = (
    { ctas, urls }: Pick<DecisionPageSite, 'ctas' | 'urls'>,
    demoUrl?: string
): DecisionPageCta[] =>
    ctas?.hero ?? [
        { action: 'get-started', url: urls.getStarted, label: HERO_CTAS.getStarted },
        { action: 'demo', url: demoUrl ?? urls.demo, label: HERO_CTAS.demo },
    ];

/** The get started panel's two calls to action: the site's own, or the docs and a trial licence. */
export const getStartedCtas = ({ ctas, urls }: Pick<DecisionPageSite, 'ctas' | 'urls'>): DecisionPageCta[] =>
    ctas?.getStarted ?? [
        { action: 'get-started', url: urls.getStarted, label: GET_STARTED_CTAS.docs },
        { action: 'trial', url: urls.trial, label: GET_STARTED_CTAS.trial },
    ];
