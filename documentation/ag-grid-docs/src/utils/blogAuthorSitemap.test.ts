import { filterBlogAuthorSitemap, isNoindexed } from './blogAuthorSitemap';

const AUTHOR = 'https://www.ag-grid.com/blog/author';

const GHOST_XML =
    '<?xml version="1.0" encoding="UTF-8"?><?xml-stylesheet type="text/xsl" href="//www.ag-grid.com/blog/sitemap.xsl"?>' +
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">' +
    `<url><loc>${AUTHOR}/sean/</loc><lastmod>2026-12-17T11:49:03.000Z</lastmod>` +
    '<image:image><image:loc>https://www.ag-grid.com/blog/content/images/sean.png</image:loc></image:image></url>' +
    `<url><loc>${AUTHOR}/ali/</loc><lastmod>2026-11-20T18:13:16.000Z</lastmod></url>` +
    `<url><loc>${AUTHOR}/kiril/</loc><lastmod>2026-12-15T17:13:21.000Z</lastmod></url>` +
    `<url><loc>${AUTHOR}/external/</loc><lastmod>2026-10-01T10:00:00.000Z</lastmod></url>` +
    '</urlset>';

/** The theme's head on an indexable author page, and on a noindexed one (default.hbs, SE-103). */
const INDEXABLE_HTML = '<head><meta name="robots" content="max-image-preview:large"></head>';
const NOINDEX_HTML =
    '<head><meta name="robots" content="noindex">\n<meta name="robots" content="max-image-preview:large"></head>';

const checkWith =
    (pages: Record<string, string | Error>) =>
    async (loc: string): Promise<boolean> => {
        const page = pages[loc];
        if (page === undefined || page instanceof Error) {
            throw page ?? new Error('HTTP 404');
        }
        return !isNoindexed(page);
    };

describe('blog author sitemap (SE-265)', () => {
    test('keeps only the author pages that are not noindexed, with Ghost lastmod and order', async () => {
        const { xml, noindexed } = await filterBlogAuthorSitemap(
            GHOST_XML,
            checkWith({
                [`${AUTHOR}/sean/`]: INDEXABLE_HTML,
                [`${AUTHOR}/ali/`]: NOINDEX_HTML,
                [`${AUTHOR}/kiril/`]: INDEXABLE_HTML,
                [`${AUTHOR}/external/`]: NOINDEX_HTML,
            })
        );

        expect(xml).toBe(
            '<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' +
                `<url><loc>${AUTHOR}/sean/</loc><lastmod>2026-12-17T11:49:03.000Z</lastmod></url>` +
                `<url><loc>${AUTHOR}/kiril/</loc><lastmod>2026-12-15T17:13:21.000Z</lastmod></url>` +
                '</urlset>\n'
        );
        expect(noindexed).toEqual([`${AUTHOR}/ali/`, `${AUTHOR}/external/`]);
    });

    test('leaves out, and reports, an author page that could not be checked', async () => {
        const { xml, unchecked } = await filterBlogAuthorSitemap(
            GHOST_XML,
            checkWith({
                [`${AUTHOR}/sean/`]: INDEXABLE_HTML,
                [`${AUTHOR}/ali/`]: new Error('HTTP 503'),
                [`${AUTHOR}/kiril/`]: INDEXABLE_HTML,
                [`${AUTHOR}/external/`]: NOINDEX_HTML,
            })
        );

        expect(xml).not.toContain('/author/ali/');
        expect(unchecked).toEqual([`${AUTHOR}/ali/ (HTTP 503)`]);
    });

    test('ignores entries that are not author pages', async () => {
        const xml = `<urlset><url><loc>https://www.ag-grid.com/blog/tag/tutorial/</loc></url><url><loc>${AUTHOR}/sean/</loc></url></urlset>`;
        const checked: string[] = [];

        const result = await filterBlogAuthorSitemap(xml, async (loc) => {
            checked.push(loc);
            return true;
        });

        expect(checked).toEqual([`${AUTHOR}/sean/`]);
        expect(result.xml).not.toContain('/tag/');
    });

    test('checks at most `concurrency` pages at once', async () => {
        let inFlight = 0;
        let maxInFlight = 0;

        await filterBlogAuthorSitemap(
            GHOST_XML,
            async () => {
                maxInFlight = Math.max(maxInFlight, ++inFlight);
                await new Promise((resolve) => setTimeout(resolve, 5));
                inFlight--;
                return true;
            },
            2
        );

        expect(maxInFlight).toBe(2);
    });
});

describe('noindex detection (SE-265)', () => {
    test.each([
        ['the theme meta tag', NOINDEX_HTML, null],
        ['single-quoted attributes', "<meta content='noindex, follow' name='robots'>", null],
        ['the X-Robots-Tag header', INDEXABLE_HTML, 'noindex'],
    ])('finds noindex in %s', (_, html, header) => {
        expect(isNoindexed(html, header)).toBe(true);
    });

    test.each([
        ['an indexable page', INDEXABLE_HTML],
        ['noindex in another meta tag', '<meta name="description" content="Why we noindex tag pages">'],
        ['noindex in the body text', '<p>robots noindex</p>'],
    ])('does not flag %s', (_, html) => {
        expect(isNoindexed(html)).toBe(false);
    });
});
