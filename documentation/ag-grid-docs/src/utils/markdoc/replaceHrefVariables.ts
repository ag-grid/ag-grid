import type { Framework } from '@ag-grid-types';
import { PRODUCTION_STUDIO_SITE_URL, agGridVersion } from '@constants';

/**
 * Markdoc variables that can be used in a link `href`.
 *
 * Markdoc does not resolve variables inside attribute strings, so
 * `{% link href="{% $agGridVersion %}" %}` reaches the link renderers with the variable as text.
 *
 * `$framework` is the framework the page is rendered for, so a link can point at another site's
 * page for the same framework, such as `{% $PRODUCTION_STUDIO_SITE_URL %}/{% $framework %}/`.
 */
const HREF_VARIABLES: Record<string, string> = {
    agGridVersion,
    PRODUCTION_STUDIO_SITE_URL,
};

export function replaceHrefVariables(href: string, framework: Framework): string {
    const variables: Record<string, string> = { ...HREF_VARIABLES, framework };

    return href.replace(/\{% \$(\w+) %\}/g, (variable, name: string) => variables[name] ?? variable);
}
