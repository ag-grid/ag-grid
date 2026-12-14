/**
 * Applies the `internalLinkShape` rules to the links written in site source, so a redirecting link fails
 * at lint time. Links are found line by line, so an href split across lines is missed.
 */
import {
    type InternalLinkShapeIssue,
    describeInternalLinkShapeIssue,
    getInternalLinkShapeIssues,
    isInternalHref,
} from './internalLinkShape';

export interface SourceLink {
    line: number;
    column: number;
    href: string;
    /** Rendered by the markdoc link tag, which adds the trailing slash itself. */
    slashAdded: boolean;
}

export interface SourceLinkOptions {
    /** The site's markdoc link tag also adds the trailing slash when the link has a query or fragment. */
    slashBeforeSuffix?: boolean;
}

export interface SourceLinkShapeIssue {
    line: number;
    column: number;
    href: string;
    rule: InternalLinkShapeIssue['type'];
    message: string;
}

const SOURCE_FILE = /\.(astro|[cm]?[jt]sx?|json|md|mdoc|mdx|html|ya?ml)$/i;
// Test fixtures, the link-checker baseline and htaccess redirect targets are not page links.
const SKIPPED_FILE =
    /(\.(test|spec)\.[cm]?[jt]sx?$|\.test-utils\.[cm]?[jt]s$|(^|\/)link-checker-baseline\.json$|(^|\/)internalLinkShape\.ts$|(^|\/)htaccess\/)/;

const TRAILING_PUNCTUATION = /[.,;:!?*]+$/;
const CODE_FILE = /\.(astro|[cm]?[jt]sx?)$/i;
const COMMENT_LINE = /^\s*(\/\/|\/\*|\*)/;
/** Astro renders these with its own markdown pipeline, which does not add the trailing slash. */
const PLAIN_MARKDOWN_FILE = /\.mdx?$/i;
const MARKDOC_FILE = /\.mdoc$/i;
const QUERY_OR_FRAGMENT = /[?#]/;
const AMPERSAND_ENTITY = /&(?:amp|#38|#x26);/gi;
/** The href as the shape rules read it: a markdoc `./` link resolves under the site root like a `/` link. */
const toCheckedHref = (href: string) => href.replace(/^\.\//, '/').replace(AMPERSAND_ENTITY, '&');

/** Absolute links to any ag-grid.com host; `isInternalHref` decides which hosts are this site. */
const ABSOLUTE_LINK =
    /(?<![\w.@-])(?:https?:)?\/\/(?:[a-z0-9-]+\.)*ag-grid\.com(?::\d+)?(?:[/?#][^\s"'`<>()[\]{}\\|^]*)?/gi;
/** A URL cut short by interpolation (`${…}`, `{…}`, `<!-- … -->`) is a template, not a link. */
const INTERPOLATION_NEXT = /^[{<$]/;
/** A constant or key that holds a base or prefix to build links from, not a link itself. */
const BASE_ASSIGNMENT = /\b[\w$]*(?:base|prefix|origin|root|host|domain|site_?urls?)[\w$]*["']?\s*[:=]\s*\[?\s*["'`]$/i;
const BASE_KEY = /base|prefix|origin|root/i;

/** The quotes may be escaped, as in HTML held in a JSON string. */
const HREF_ATTRIBUTE = /\bhref\s*=\s*\{?\s*\\?(?<q>["'`])(?<href>\/(?!\/)[^"'`\s\\]*)\\?\k<q>/g;
/** Link-valued keys only: keys such as `path` and `from` hold routes, not links. */
const CODE_LINK_KEY =
    /(?<![\w$])["']?(?<key>href|url|link|[a-z][a-zA-Z]*(?:Url|Href|Link))["']?\s*:\s*(?<q>["'`])(?<href>\/(?!\/)[^"'`\s]*)\k<q>/g;
/** Only a quoted key is a JSON key; an unquoted one sits inside a string value, such as a code sample. */
const JSON_LINK_KEY =
    /(?<![\w$])"(?<key>href|url|link|[a-z][a-zA-Z]*(?:Url|Href|Link))"\s*:\s*"(?<href>\/(?!\/)[^"\s]*)"/g;
const MARKDOWN_LINK = /\]\(\s*(?<href>\/(?!\/)[^)\s]*)/g;
const MARKDOC_LINK = /\]\(\s*(?<href>\.?\/(?!\/)[^)\s]*)/g;
const JSON_FILE = /\.json$/i;

const relativeLinkPatterns = (file: string) => [
    { pattern: HREF_ATTRIBUTE, slashAdded: false },
    { pattern: JSON_FILE.test(file) ? JSON_LINK_KEY : CODE_LINK_KEY, slashAdded: false },
    { pattern: MARKDOC_FILE.test(file) ? MARKDOC_LINK : MARKDOWN_LINK, slashAdded: true },
];

/** Whether `path` is a source file that can hold page links. */
export function isCheckedSourceFile(path: string): boolean {
    return SOURCE_FILE.test(path) && !SKIPPED_FILE.test(path);
}

function extractLineLinks(
    text: string,
    file: string,
    { slashBeforeSuffix }: SourceLinkOptions
): Array<Omit<SourceLink, 'line'>> {
    if (CODE_FILE.test(file) && COMMENT_LINE.test(text)) {
        return [];
    }
    const found = new Map<number, { href: string; slashAdded: boolean }>();
    const add = (href: string, index: number, slashAdded: boolean) => {
        const trimmed = href.replace(TRAILING_PUNCTUATION, '');
        if (trimmed === '' || trimmed.includes('{') || /\$(\d|$)/.test(trimmed) || found.has(index)) {
            return;
        }
        found.set(index, {
            href: trimmed,
            slashAdded: slashAdded && (slashBeforeSuffix || !QUERY_OR_FRAGMENT.test(trimmed)),
        });
    };
    for (const match of text.matchAll(ABSOLUTE_LINK)) {
        const next = text.slice(match.index + match[0].length);
        if (INTERPOLATION_NEXT.test(next) || BASE_ASSIGNMENT.test(text.slice(0, match.index))) {
            continue;
        }
        add(match[0], match.index, false);
    }
    for (const { pattern, slashAdded } of relativeLinkPatterns(file)) {
        for (const match of text.matchAll(pattern)) {
            const { key, href } = match.groups!;
            if (key != null && BASE_KEY.test(key)) {
                continue;
            }
            add(href, match.index + match[0].lastIndexOf(href), slashAdded && !PLAIN_MARKDOWN_FILE.test(file));
        }
    }
    return [...found.entries()].sort(([a], [b]) => a - b).map(([index, link]) => ({ ...link, column: index + 1 }));
}

/** Every internal link in `text`, the contents of `file`, in source order. */
export function extractSourceLinks(text: string, file: string, options: SourceLinkOptions = {}): SourceLink[] {
    return text
        .replace(/\r\n/g, '\n')
        .split('\n')
        .flatMap((lineText, index) =>
            extractLineLinks(lineText, file, options)
                .map((link) => ({ ...link, line: index + 1 }))
                .filter(({ href }) => isInternalHref(toCheckedHref(href)))
        );
}

/** The links in `text`, the contents of `file`, that would redirect or carry UTM parameters. */
export function getSourceLinkShapeIssues(
    text: string,
    file: string,
    options: SourceLinkOptions = {}
): SourceLinkShapeIssue[] {
    return extractSourceLinks(text, file, options).flatMap(({ line, column, href, slashAdded }) =>
        getInternalLinkShapeIssues(toCheckedHref(href))
            .filter((issue) => !(slashAdded && issue.type === 'missing-trailing-slash'))
            .map((issue) => ({
                line,
                column,
                href,
                rule: issue.type,
                message: describeInternalLinkShapeIssue({ ...issue, href }),
            }))
    );
}
