import { type SitemapUrl, toUrlsetXml } from './blogTagSitemap';

/**
 * SE-265: the blog author pages that are indexable.
 *
 * Unlike the tags (SE-106), there is no fixed list to keep here: the blog theme (ag-grid-blog-theme,
 * `default.hbs`) noindexes the generic `external` author and every author with fewer than two
 * posts, so the set changes whenever a post is published. Each author page Ghost lists is fetched
 * instead, and only the ones the theme did not noindex are kept, so this follows the theme's rule
 * whatever it becomes.
 */

/** Written to the root of the build output, and listed in the sitemap index. */
export const BLOG_AUTHOR_SITEMAP_FILE = 'sitemap-blog-authors.xml';

/** Reads the robots meta tags and the X-Robots-Tag header of a fetched page. */
export function isNoindexed(html: string, xRobotsTag?: string | null) {
    if (xRobotsTag && /noindex/i.test(xRobotsTag)) {
        return true;
    }
    for (const [tag] of html.matchAll(/<meta\b[^>]*>/gi)) {
        if (/\bname=["']?robots["']?/i.test(tag) && /\bcontent=["'][^"']*noindex/i.test(tag)) {
            return true;
        }
    }
    return false;
}

const parseUrls = (xml: string): SitemapUrl[] =>
    [...xml.matchAll(/<url>[\s\S]*?<\/url>/g)].flatMap(([block]) => {
        const loc = block.match(/<loc>([^<]+)<\/loc>/)?.[1]?.trim();
        return loc ? [{ loc, lastmod: block.match(/<lastmod>([^<]+)<\/lastmod>/)?.[1]?.trim() }] : [];
    });

/** `true` to keep the author page, `false` if it is noindexed. Throws if it cannot be checked. */
export type AuthorPageCheck = (loc: string) => Promise<boolean>;

/**
 * Ghost's `sitemap-authors.xml` lists every author with a post and cannot be filtered from the
 * theme, so listing it in the sitemap index would point crawlers at the noindexed author pages.
 * Instead, keep only the author pages `isIndexable` accepts, with Ghost's own lastmod and order.
 *
 * `noindexed` lists the author pages left out as noindexed; `unchecked` the ones left out because
 * they could not be checked (a page that did not load is not one to list).
 */
export async function filterBlogAuthorSitemap(ghostXml: string, isIndexable: AuthorPageCheck, concurrency = 5) {
    const urls = parseUrls(ghostXml).filter(({ loc }) => /\/author\/[^/]+\/?$/.test(loc));
    const results: Array<boolean | Error> = new Array(urls.length);

    let next = 0;
    const worker = async () => {
        while (next < urls.length) {
            const i = next++;
            try {
                results[i] = await isIndexable(urls[i].loc);
            } catch (error) {
                results[i] = error as Error;
            }
        }
    };
    await Promise.all(Array.from({ length: Math.min(concurrency, urls.length) }, worker));

    return {
        xml: toUrlsetXml(urls.filter((_, i) => results[i] === true)),
        noindexed: urls.filter((_, i) => results[i] === false).map(({ loc }) => loc),
        unchecked: urls
            .map(({ loc }, i) => ({ loc, result: results[i] }))
            .filter(({ result }) => result instanceof Error)
            .map(({ loc, result }) => `${loc} (${(result as Error).message})`),
    };
}

/**
 * Fetches an author page and checks it for noindex. Redirected or failed pages throw, so they are
 * left out rather than listed.
 */
export const fetchAuthorPageCheck: AuthorPageCheck = async (loc) => {
    const response = await fetch(loc, { redirect: 'manual', signal: AbortSignal.timeout(30_000) });
    if (response.status !== 200) {
        throw new Error(`HTTP ${response.status}`);
    }
    return !isNoindexed(await response.text(), response.headers.get('x-robots-tag'));
};
