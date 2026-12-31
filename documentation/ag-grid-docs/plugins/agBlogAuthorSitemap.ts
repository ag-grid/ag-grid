import type { AstroIntegration } from 'astro';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
    BLOG_AUTHOR_SITEMAP_FILE,
    fetchAuthorPageCheck,
    filterBlogAuthorSitemap,
} from '../src/utils/blogAuthorSitemap';
import { toUrlsetXml } from '../src/utils/blogTagSitemap';

/**
 * SE-265: writes `sitemap-blog-authors.xml`, Ghost's author sitemap filtered to the author pages
 * the blog theme does not noindex, so it can be listed in the sitemap index. Refreshed on each docs
 * build, as agBlogTagSitemap does for the tags (SE-106).
 *
 * Does nothing when `ghostSitemapUrl` is not set.
 */
export default function agBlogAuthorSitemap({ ghostSitemapUrl }: { ghostSitemapUrl?: string }): AstroIntegration {
    return {
        name: 'ag-blog-author-sitemap',
        hooks: {
            'astro:build:done': async ({ dir, logger }) => {
                if (!ghostSitemapUrl) {
                    logger.info('BLOG_AUTHORS_SITEMAP_URL not set - skipping the blog author sitemap.');
                    return;
                }

                let xml: string;
                try {
                    const response = await fetch(ghostSitemapUrl, { signal: AbortSignal.timeout(30_000) });
                    if (!response.ok) {
                        throw new Error(`HTTP ${response.status}`);
                    }
                    const result = await filterBlogAuthorSitemap(await response.text(), fetchAuthorPageCheck);
                    if (result.unchecked.length) {
                        logger.warn(
                            `Left out blog author page(s) that could not be checked: ${result.unchecked.join(', ')}`
                        );
                    }
                    logger.info(`Left out ${result.noindexed.length} noindexed blog author page(s).`);
                    xml = result.xml;
                } catch (error) {
                    // Unlike the tags there is no fixed list to fall back on, and listing an author
                    // unchecked could list a noindexed page: write an empty sitemap until the next build.
                    logger.warn(
                        `Could not fetch ${ghostSitemapUrl} (${(error as Error).message}) - writing an empty author sitemap.`
                    );
                    xml = toUrlsetXml([]);
                }

                await fs.writeFile(path.join(fileURLToPath(dir), BLOG_AUTHOR_SITEMAP_FILE), xml, 'utf8');
                logger.info(`Wrote ${BLOG_AUTHOR_SITEMAP_FILE}.`);
            },
        },
    };
}
