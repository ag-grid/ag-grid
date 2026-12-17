import type { Framework, InternalFramework } from '@ag-grid-types';
import type { BreadcrumbTrailItem } from '@ag-website-shared/components/breadcrumbs/docsBreadcrumbs';
import {
    type BreadcrumbItem,
    type FaqItem,
    type JsonLdObject,
    buildAgGridOrganization,
    buildBreadcrumbList,
    buildDocsTopic,
    buildFAQPage,
    buildSoftwareApplication,
    buildSoftwareSourceCode,
    buildTechArticle,
    buildWebSite,
    getDocsTopicId,
    getSoftwareApplicationId,
    getTechArticleId,
    markdownToPlainText,
    siteRootUrl,
} from '@ag-website-shared/utils/structuredData';
import { DOCS_FRAMEWORK_REDIRECT_PAGE } from '@components/docs/constants';
import { TYPESCRIPT_INTERNAL_FRAMEWORKS } from '@components/example-generator/types';
import { FRAMEWORKS, isFrameworkLandingHub } from '@constants';
import { getFrameworkDisplayText, getFrameworkFromInternalFramework } from '@utils/framework';

const FRAMEWORK_PACKAGES: Record<Framework, string> = {
    javascript: 'ag-grid-community',
    react: 'ag-grid-react',
    angular: 'ag-grid-angular',
    vue: 'ag-grid-vue3',
};

interface SiteStructuredDataInput {
    canonicalUrlBase: string;
    name: string;
    description: string;
    /** The AG Grid package version; any pre-release suffix is dropped. */
    version: string;
}

/**
 * Structured data emitted on every page: the company, the site, and AG Grid itself. Only the
 * Community offer is listed, as Google rejects an offer without a price.
 */
export function buildSiteStructuredData({
    canonicalUrlBase,
    name,
    description,
    version,
}: SiteStructuredDataInput): JsonLdObject[] {
    return [
        buildAgGridOrganization(),
        buildWebSite({ canonicalUrlBase, name, description }),
        buildSoftwareApplication({
            canonicalUrlBase,
            name: 'AG Grid',
            version: version.split('-')[0],
            sameAs: ['https://www.npmjs.com/package/ag-grid-community'],
            offers: [
                {
                    '@type': 'Offer',
                    name: 'AG Grid Community',
                    price: '0',
                    priceCurrency: 'USD',
                    url: `${siteRootUrl(canonicalUrlBase)}license-pricing/`,
                },
            ],
        }),
    ];
}

/**
 * The home page `FAQPage`. Answers are reduced from markdown to plain text so the structured data
 * matches the visible answer and stays valid for rich results.
 */
export function buildHomepageFAQPage({
    canonicalUrlBase,
    items,
}: {
    canonicalUrlBase: string;
    items: FaqItem[];
}): JsonLdObject {
    return buildFAQPage({
        pageUrl: siteRootUrl(canonicalUrlBase),
        items: items.map(({ question, answer }) => ({ question, answer: markdownToPlainText(answer) })),
    });
}

export function getDocsPageUrl({
    canonicalUrlBase,
    framework,
    pageName,
}: {
    canonicalUrlBase: string;
    framework: Framework;
    pageName: string;
}): string {
    return `${siteRootUrl(canonicalUrlBase)}${framework}-data-grid/${pageName}/`;
}

interface DocsPageStructuredDataInput {
    canonicalUrlBase: string;
    framework: Framework;
    pageName: string;
    title: string;
    description: string;
    isEnterprise?: boolean;
    /** The page's `frameworks` frontmatter; when set, only these variants are generated. */
    frameworks?: Framework[];
}

/**
 * Page-level structured data for a framework docs page: the `TechArticle`, the topic node
 * shared by every framework variant of the page, and a `BreadcrumbList`. The page's
 * examples add their own `SoftwareSourceCode` nodes (see `DocsExampleRunner.astro`).
 */
export function buildDocsPageStructuredData({
    canonicalUrlBase,
    framework,
    pageName,
    title,
    description,
    isEnterprise,
    frameworks,
}: DocsPageStructuredDataInput): JsonLdObject[] {
    const pageUrl = getDocsPageUrl({ canonicalUrlBase, framework, pageName });
    const frameworkDisplayText = getFrameworkDisplayText(framework);
    // Matches `getDocsPages`, so the topic only lists variants that are actually generated.
    const variantFrameworks = FRAMEWORKS.filter((variant) => !frameworks || frameworks.includes(variant));

    return [
        buildTechArticle({
            canonicalUrlBase,
            pageUrl,
            title,
            description,
            aboutEntityId: getSoftwareApplicationId(canonicalUrlBase),
            topicId: getDocsTopicId(canonicalUrlBase, pageName),
            keywords: [frameworkDisplayText, `${frameworkDisplayText} Data Grid`, 'AG Grid', title],
            dependencies: [FRAMEWORK_PACKAGES[framework], ...(isEnterprise ? ['ag-grid-enterprise'] : [])],
        }),
        buildDocsTopic({
            canonicalUrlBase,
            pageName,
            name: title,
            variantPageUrls: variantFrameworks.map((variant) =>
                getDocsPageUrl({ canonicalUrlBase, framework: variant, pageName })
            ),
        }),
        buildBreadcrumbList({
            pageUrl,
            items: getDocsBreadcrumbItems({ siteUrl: canonicalUrlBase, framework, pageName, title }),
        }),
    ];
}

/**
 * Site root, then the framework's docs root, then the page. A framework without a landing hub
 * redirects its root to `DOCS_FRAMEWORK_REDIRECT_PAGE`, so the crumb points at that page
 * instead, and is dropped on that page itself rather than repeating it.
 *
 * The URLs are built on `siteUrl`: the canonical URL base for the `BreadcrumbList`, and the site's
 * own base URL for the breadcrumb shown on the page, so the two always list the same pages.
 */
export function getDocsBreadcrumbItems({
    siteUrl,
    framework,
    pageName,
    title,
}: {
    siteUrl: string;
    framework: Framework;
    pageName: string;
    title: string;
}): BreadcrumbItem[] {
    const siteRoot = siteRootUrl(siteUrl);
    const pageUrl = getDocsPageUrl({ canonicalUrlBase: siteUrl, framework, pageName });
    const frameworkRootUrl = isFrameworkLandingHub(framework)
        ? `${siteRoot}${framework}-data-grid/`
        : getDocsPageUrl({ canonicalUrlBase: siteUrl, framework, pageName: DOCS_FRAMEWORK_REDIRECT_PAGE });
    const frameworkItems =
        frameworkRootUrl === pageUrl ? [] : [{ name: getFrameworkStepName(framework), url: frameworkRootUrl }];

    return [{ name: 'AG Grid', url: siteRoot }, ...frameworkItems, { name: title, url: pageUrl }];
}

/**
 * The breadcrumb shown on a docs page: the `BreadcrumbList` trail on the site's own URLs, except
 * that a framework without a landing hub shows its step as plain text, on every page including
 * `DOCS_FRAMEWORK_REDIRECT_PAGE`, rather than linking it to that page. The structured data cannot
 * do the same, as a step without a URL is only valid there as the last one.
 */
export function getVisibleDocsBreadcrumbItems({
    siteUrl,
    framework,
    pageName,
    title,
}: {
    siteUrl: string;
    framework: Framework;
    pageName: string;
    title: string;
}): BreadcrumbTrailItem[] {
    const items = getDocsBreadcrumbItems({ siteUrl, framework, pageName, title });
    if (isFrameworkLandingHub(framework)) {
        return items;
    }

    return [items[0], { name: getFrameworkStepName(framework) }, items[items.length - 1]];
}

function getFrameworkStepName(framework: Framework): string {
    return `${getFrameworkDisplayText(framework)} Data Grid`;
}

/**
 * The `SoftwareSourceCode` node for an example embedded on a framework docs page, linked to that
 * page's `TechArticle`. `internalFramework` is the example's resolved framework, which can differ
 * from the page's (see `getExampleSourceCodeProperties`).
 */
export function buildExampleSourceCode({
    canonicalUrlBase,
    framework,
    pageName,
    exampleName,
    internalFramework,
}: {
    canonicalUrlBase: string;
    framework: Framework;
    pageName: string;
    exampleName: string;
    internalFramework: InternalFramework;
}): JsonLdObject {
    const pageUrl = getDocsPageUrl({ canonicalUrlBase, framework, pageName });
    return buildSoftwareSourceCode({
        pageUrl,
        exampleName,
        ...getExampleSourceCodeProperties(internalFramework),
        aboutEntityId: getTechArticleId(pageUrl),
    });
}

/**
 * `programmingLanguage` and `runtimePlatform` for an embedded example's `SoftwareSourceCode` node.
 * Takes the example's resolved internal framework rather than the page's: an example that does not
 * support the page's framework falls back to TypeScript or vanilla JavaScript source.
 */
export function getExampleSourceCodeProperties(internalFramework: InternalFramework): {
    programmingLanguage: string;
    runtimePlatform: string;
} {
    // Vue examples are written in TypeScript too, though `TYPESCRIPT_INTERNAL_FRAMEWORKS` leaves them out
    const isTypeScript = TYPESCRIPT_INTERNAL_FRAMEWORKS.includes(internalFramework) || internalFramework === 'vue3';
    return {
        programmingLanguage: isTypeScript ? 'TypeScript' : 'JavaScript',
        runtimePlatform: getFrameworkDisplayText(getFrameworkFromInternalFramework(internalFramework)),
    };
}
