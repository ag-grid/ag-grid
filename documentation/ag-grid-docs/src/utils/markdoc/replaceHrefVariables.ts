import { PRODUCTION_STUDIO_SITE_URL, agGridVersion } from '@constants';

/**
 * Markdoc variables that can be used in a link `href`.
 *
 * Markdoc does not resolve variables inside attribute strings, so
 * `{% link href="{% $agGridVersion %}" %}` reaches the link renderers with the variable as text.
 */
const HREF_VARIABLES: Record<string, string> = {
    agGridVersion,
    PRODUCTION_STUDIO_SITE_URL,
};

export function replaceHrefVariables(href: string): string {
    return href.replace(/\{% \$(\w+) %\}/g, (variable, name: string) => HREF_VARIABLES[name] ?? variable);
}
