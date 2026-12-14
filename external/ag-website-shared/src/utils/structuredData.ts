import agGridOrganization from '@ag-website-shared/content/organization/agGridOrganization.json';
import { PRODUCTION_GRID_SITE_URL } from '@constants';

/**
 * Builders for schema.org JSON-LD structured data emitted in the page <head>.
 *
 * Builders return graph-node objects without `@context` — the surrounding
 * `<JsonLd>` component supplies a single `@context` at the top of the emitted
 * `@graph`. Stable `@id` URIs (derived from `canonicalUrlBase`) let nodes
 * reference each other (Organization, WebSite, SoftwareApplication).
 *
 * Shared across AG Grid, AG Charts, and AG Studio. Brand-specific values
 * (organisation name, product name, offers, etc.) are passed in by the caller.
 */

export type JsonLdObject = Record<string, unknown>;

export interface ContactPoint {
    /**
     * schema.org contactType, e.g. `sales` or `technical support`. These line
     * up with the enquiry-type options offered on the contact page.
     */
    contactType: string;
    url?: string;
    telephone?: string;
    email?: string;
    availableLanguage?: string | string[];
    /** Geographic area the contact point serves, e.g. `Worldwide`. */
    areaServed?: string | string[];
}

export interface OrganizationFounder {
    name: string;
    /**
     * Authoritative entries for the person (e.g. their Wikidata item), so the
     * emitted `Person` node can be tied to the same entity across sources.
     */
    sameAs?: string[];
    url?: string;
}

export interface OrganizationAddress {
    streetAddress: string;
    addressLocality: string;
    postalCode: string;
    /** ISO 3166-1 alpha-2 country code (e.g. `GB`) — the form Google expects. */
    addressCountry: string;
    addressRegion?: string;
}

/**
 * A registry identifier for the organisation, emitted as a schema.org
 * `PropertyValue`. `propertyID` names the register (e.g. `Companies House`,
 * `VAT`) so each value is attributable to the source that issued it.
 */
export interface OrganizationIdentifier {
    propertyID: string;
    value: string;
}

interface OrgInput {
    canonicalUrlBase: string;
    name: string;
    logoUrl: string;
    sameAs: string[];
    /** Optional short company description, emitted as the Organization `description`. */
    description?: string;
    /** Optional registered legal name, emitted as the Organization `legalName`. */
    legalName?: string;
    /** Optional founding date in ISO 8601 (`YYYY-MM-DD`), emitted as `foundingDate`. */
    foundingDate?: string;
    /** Optional registered address, emitted as a nested schema.org `PostalAddress`. */
    address?: OrganizationAddress;
    /**
     * Optional registry identifiers (company number, VAT number, etc.), emitted
     * as an `identifier` array of schema.org `PropertyValue` nodes.
     */
    identifiers?: OrganizationIdentifier[];
    /** Optional founder, emitted as a nested schema.org `Person`. */
    founder?: OrganizationFounder;
    /**
     * Optional points of contact (sales, technical support, etc.). Emitted as
     * a `contactPoint` array on the Organization so any page referencing the
     * Organization by `@id` (e.g. the ContactPage) inherits them.
     */
    contactPoints?: ContactPoint[];
}

interface WebSiteInput {
    canonicalUrlBase: string;
    name: string;
    description: string;
}

interface SoftwareApplicationInput {
    canonicalUrlBase: string;
    name: string;
    version: string;
    applicationCategory?: string;
    operatingSystem?: string;
    offers?: JsonLdObject[];
    /**
     * Authoritative entries for the application itself, e.g. its npm package
     * page. These identify the software, not the company that publishes it —
     * company-level profiles belong on the Organization's `sameAs`.
     */
    sameAs?: string[];
}

interface SoftwareSourceCodeInput {
    pageUrl: string;
    /** Unique among the examples on the page, used to key the node's `@id`. */
    exampleName: string;
    programmingLanguage: string;
    /** Framework the example runs on (e.g. `React`), emitted as `runtimePlatform`. */
    runtimePlatform?: string;
    /** `@id` of the `TechArticle` this example illustrates, so the two nodes stay linked. */
    aboutEntityId?: string;
}

interface TechArticleInput {
    canonicalUrlBase: string;
    pageUrl: string;
    title: string;
    description: string;
    /**
     * Optional `@id` of the entity this article is about (e.g. a
     * SoftwareApplication emitted elsewhere on the site). When omitted,
     * `about` is not set.
     */
    aboutEntityId?: string;
    /**
     * Optional `@id` of the docs topic this article is one framework variant of
     * (see `buildDocsTopic`). Emitted alongside the WebSite in `isPartOf`, so
     * every variant of a page declares the same set.
     */
    topicId?: string;
    keywords?: string[];
    /** Packages the article's steps need (e.g. `ag-grid-react`), emitted as `dependencies`. */
    dependencies?: string[];
}

interface DocsTopicInput {
    canonicalUrlBase: string;
    /** Framework-neutral page name shared by every variant, e.g. `column-definitions`. */
    pageName: string;
    name: string;
    /** URLs of every framework variant of the page, including the current one. */
    variantPageUrls: string[];
}

export interface BreadcrumbItem {
    name: string;
    url: string;
}

interface BreadcrumbListInput {
    pageUrl: string;
    items: BreadcrumbItem[];
}

export interface FaqItem {
    question: string;
    answer: string;
}

interface FAQPageInput {
    pageUrl: string;
    items: FaqItem[];
}

export interface SiteNavigationItem {
    name: string;
    url: string;
}

interface SiteNavigationElementInput {
    canonicalUrlBase: string;
    items: SiteNavigationItem[];
}

interface ContactPageInput {
    canonicalUrlBase: string;
    pageUrl: string;
    name: string;
}

/**
 * Return `canonicalUrlBase` with a trailing slash, so callers can append a
 * site-root-relative path or fragment without worrying about the input form
 * or doubled slashes. Works for both host-level bases (`https://example.com`)
 * and subpath bases (`https://example.com/charts`) — both produce the same
 * output as their trailing-slash equivalents.
 *
 * `new URL('/x', base)` is NOT a safe substitute for subpath bases — the
 * absolute path resolves against the host and discards the subpath segment.
 */
export function siteRootUrl(canonicalUrlBase: string): string {
    return canonicalUrlBase.endsWith('/') ? canonicalUrlBase : `${canonicalUrlBase}/`;
}

export const getOrganizationId = (): string => `${PRODUCTION_GRID_SITE_URL}/#organization`;
export const getWebSiteId = (canonicalUrlBase: string): string => `${siteRootUrl(canonicalUrlBase)}#website`;
export const getSoftwareApplicationId = (canonicalUrlBase: string): string =>
    `${siteRootUrl(canonicalUrlBase)}#software-application`;
export const getSiteNavigationElementId = (canonicalUrlBase: string): string =>
    `${siteRootUrl(canonicalUrlBase)}#site-navigation`;

export const getTechArticleId = (pageUrl: string): string => `${pageUrl}${ARTICLE_ID_FRAGMENT}`;
export const getDocsTopicId = (canonicalUrlBase: string, pageName: string): string =>
    `${siteRootUrl(canonicalUrlBase)}${DOCS_TOPIC_ID_FRAGMENT}-${pageName}`;

const ARTICLE_ID_FRAGMENT = '#article';
const SOURCE_CODE_ID_FRAGMENT = '#source-code';
const BREADCRUMB_ID_FRAGMENT = '#breadcrumb';
const DOCS_TOPIC_ID_FRAGMENT = '#docs-topic';
const FAQ_ID_FRAGMENT = '#faq';
const CONTACT_PAGE_ID_FRAGMENT = '#contact-page';

export function buildOrganization({
    canonicalUrlBase,
    name,
    logoUrl,
    sameAs,
    description,
    legalName,
    foundingDate,
    address,
    identifiers,
    founder,
    contactPoints,
}: OrgInput): JsonLdObject {
    const result: JsonLdObject = {
        '@type': 'Organization',
        '@id': getOrganizationId(),
        name,
        url: siteRootUrl(canonicalUrlBase),
        logo: logoUrl,
        sameAs,
    };
    if (description) {
        result.description = description;
    }
    if (legalName) {
        result.legalName = legalName;
    }
    if (foundingDate) {
        result.foundingDate = foundingDate;
    }
    if (address) {
        result.address = { '@type': 'PostalAddress', ...address };
    }
    if (identifiers && identifiers.length > 0) {
        result.identifier = identifiers.map((identifier) => ({ '@type': 'PropertyValue', ...identifier }));
    }
    if (founder) {
        const founderNode: JsonLdObject = { '@type': 'Person', name: founder.name };
        if (founder.url) {
            founderNode.url = founder.url;
        }
        if (founder.sameAs && founder.sameAs.length > 0) {
            founderNode.sameAs = founder.sameAs;
        }
        result.founder = founderNode;
    }
    if (contactPoints && contactPoints.length > 0) {
        result.contactPoint = contactPoints.map((point) => ({ '@type': 'ContactPoint', ...point }));
    }
    return result;
}

/**
 * The Organization node for AG Grid Ltd, the company behind every AG product. All AG sites
 * emit it under the grid `@id` (see `getOrganizationId`); the company details live in
 * `content/organization/agGridOrganization.json`.
 */
export function buildAgGridOrganization(): JsonLdObject {
    return buildOrganization({ canonicalUrlBase: PRODUCTION_GRID_SITE_URL, ...agGridOrganization });
}

export function buildWebSite({ canonicalUrlBase, name, description }: WebSiteInput): JsonLdObject {
    return {
        '@type': 'WebSite',
        '@id': getWebSiteId(canonicalUrlBase),
        url: siteRootUrl(canonicalUrlBase),
        name,
        description,
        inLanguage: 'en',
        publisher: { '@id': getOrganizationId() },
    };
}

export function buildSoftwareApplication({
    canonicalUrlBase,
    name,
    version,
    applicationCategory = 'DeveloperApplication',
    operatingSystem = 'Web Browser',
    offers,
    sameAs,
}: SoftwareApplicationInput): JsonLdObject {
    const result: JsonLdObject = {
        '@type': 'SoftwareApplication',
        '@id': getSoftwareApplicationId(canonicalUrlBase),
        name,
        applicationCategory,
        operatingSystem,
        softwareVersion: version,
        url: siteRootUrl(canonicalUrlBase),
        publisher: { '@id': getOrganizationId() },
    };
    if (offers && offers.length > 0) {
        result.offers = offers;
    }
    if (sameAs && sameAs.length > 0) {
        result.sameAs = sameAs;
    }
    return result;
}

export function buildTechArticle({
    canonicalUrlBase,
    pageUrl,
    title,
    description,
    aboutEntityId,
    topicId,
    keywords,
    dependencies,
}: TechArticleInput): JsonLdObject {
    const websiteRef = { '@id': getWebSiteId(canonicalUrlBase) };
    const result: JsonLdObject = {
        '@type': 'TechArticle',
        '@id': getTechArticleId(pageUrl),
        headline: title,
        description,
        inLanguage: 'en',
        url: pageUrl,
        mainEntityOfPage: { '@type': 'WebPage', '@id': pageUrl },
        isPartOf: topicId ? [websiteRef, { '@id': topicId }] : websiteRef,
        publisher: { '@id': getOrganizationId() },
    };
    if (aboutEntityId) {
        result.about = { '@id': aboutEntityId };
    }
    if (keywords && keywords.length > 0) {
        result.keywords = keywords;
    }
    if (dependencies && dependencies.length > 0) {
        result.dependencies = dependencies.join(', ');
    }
    return result;
}

/**
 * Build the node that groups the framework variants of one docs page (React,
 * Angular, Vue, JavaScript) into a single set. Each variant emits the same
 * node, and each variant's `TechArticle` references it from `isPartOf`, so
 * crawlers can tell the pages are one topic rather than near-duplicates.
 */
export function buildDocsTopic({ canonicalUrlBase, pageName, name, variantPageUrls }: DocsTopicInput): JsonLdObject {
    return {
        '@type': 'CreativeWork',
        '@id': getDocsTopicId(canonicalUrlBase, pageName),
        name,
        inLanguage: 'en',
        isPartOf: { '@id': getWebSiteId(canonicalUrlBase) },
        hasPart: variantPageUrls.map((pageUrl) => ({ '@id': getTechArticleId(pageUrl) })),
    };
}

/**
 * Build a `SoftwareSourceCode` node for one runnable example embedded on a docs page.
 *
 * Deliberately omits `text`: the example's files are already crawlable as visible markup
 * (see `ExampleRunnerSourceCode.astro`), so repeating them here would only double the page
 * weight for no indexing benefit. The node exists to type and name that visible block, and
 * to link it back to the `TechArticle` it illustrates via `about`.
 */
export function buildSoftwareSourceCode({
    pageUrl,
    exampleName,
    programmingLanguage,
    runtimePlatform,
    aboutEntityId,
}: SoftwareSourceCodeInput): JsonLdObject {
    const result: JsonLdObject = {
        '@type': 'SoftwareSourceCode',
        '@id': `${pageUrl}${SOURCE_CODE_ID_FRAGMENT}-${exampleName}`,
        name: exampleName,
        programmingLanguage,
        codeSampleType: 'full',
        url: pageUrl,
    };
    if (runtimePlatform) {
        result.runtimePlatform = runtimePlatform;
    }
    if (aboutEntityId) {
        result.about = { '@id': aboutEntityId };
    }
    return result;
}

export function buildBreadcrumbList({ pageUrl, items }: BreadcrumbListInput): JsonLdObject {
    return {
        '@type': 'BreadcrumbList',
        '@id': `${pageUrl}${BREADCRUMB_ID_FRAGMENT}`,
        itemListElement: items.map((item, index) => ({
            '@type': 'ListItem',
            position: index + 1,
            name: item.name,
            item: item.url,
        })),
    };
}

/**
 * Reduce inline markdown to plain text for structured data, so a `FAQPage` answer matches the
 * visible answer and stays valid for rich results. Covers the inline markdown used in FAQ
 * answers: images, links, bold/italic emphasis, inline code, and line-leading heading, quote and
 * list markers. Inline code keeps its text as written, so `__children` is not read as bold.
 */
export const markdownToPlainText = (markdown: string): string => {
    const codeSpans: string[] = [];
    return markdown
        .replace(/`([^`]+)`/g, (_, code: string) => `\uE000${codeSpans.push(code) - 1}\uE000`) // set inline code aside
        .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1') // images -> alt text
        .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1') // links -> link text
        .replace(/(\*\*|__)(.*?)\1/g, '$2') // bold
        .replace(/(\*|_)(.*?)\1/g, '$2') // italic
        .replace(/^\s{0,3}(?:#{1,6}|>|[-*+]|\d+\.)\s+/gm, '') // heading / quote / list markers
        .replace(/\uE000(\d+)\uE000/g, (_, index: string) => codeSpans[Number(index)]); // restore inline code
};

/**
 * Build a `FAQPage` node from question/answer pairs. Answers should be plain
 * text (strip any markdown before passing them in) — schema.org allows limited
 * HTML, but the surrounding `serializeJsonLd` does not expect markdown markup.
 */
export function buildFAQPage({ pageUrl, items }: FAQPageInput): JsonLdObject {
    return {
        '@type': 'FAQPage',
        '@id': `${pageUrl}${FAQ_ID_FRAGMENT}`,
        mainEntity: items.map((item) => ({
            '@type': 'Question',
            name: item.question,
            acceptedAnswer: {
                '@type': 'Answer',
                text: item.answer,
            },
        })),
    };
}

/**
 * Build a `SiteNavigationElement` node describing the site's primary navigation.
 * Names and URLs are emitted as parallel arrays (a valid, compact schema.org
 * form) and the node references the `WebSite` it belongs to. URLs should be
 * absolute and canonical so crawlers resolve them without the framework prefix.
 */
export function buildSiteNavigationElement({ canonicalUrlBase, items }: SiteNavigationElementInput): JsonLdObject {
    return {
        '@type': 'SiteNavigationElement',
        '@id': getSiteNavigationElementId(canonicalUrlBase),
        name: items.map((item) => item.name),
        url: items.map((item) => item.url),
        isPartOf: { '@id': getWebSiteId(canonicalUrlBase) },
    };
}

/**
 * Build a `ContactPage` node for the contact page. `mainEntity` references the
 * `Organization` by `@id` rather than duplicating it, so the contact points
 * emitted on the Organization (see `buildOrganization`) describe this page.
 */
export function buildContactPage({ canonicalUrlBase, pageUrl, name }: ContactPageInput): JsonLdObject {
    return {
        '@type': 'ContactPage',
        '@id': `${pageUrl}${CONTACT_PAGE_ID_FRAGMENT}`,
        url: pageUrl,
        name,
        isPartOf: { '@id': getWebSiteId(canonicalUrlBase) },
        mainEntity: { '@id': getOrganizationId() },
    };
}

/**
 * Wrap one or more graph-node objects into a single JSON-LD document with a
 * shared `@context`. Multiple nodes are combined under `@graph`; a single node
 * is inlined alongside `@context`.
 */
export function buildJsonLdDocument(nodes: JsonLdObject[]): JsonLdObject {
    if (nodes.length === 1) {
        return { '@context': 'https://schema.org', ...nodes[0] };
    }
    return { '@context': 'https://schema.org', '@graph': nodes };
}

/**
 * Serialise a JSON-LD object for embedding inside <script type="application/ld+json">.
 *
 * Escapes `</` to `<\/` so a stray `</script>` inside any string field cannot
 * close the script tag prematurely. `set:html` does not escape inside script
 * bodies, so the caller must.
 */
export function serializeJsonLd(data: JsonLdObject): string {
    return JSON.stringify(data).replace(/<\//g, '<\\/');
}
