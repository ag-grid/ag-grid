import {
    buildAgGridOrganization,
    buildBreadcrumbList,
    buildContactPage,
    buildDocsTopic,
    buildJsonLdDocument,
    buildOrganization,
    buildSiteNavigationElement,
    buildSoftwareApplication,
    buildSoftwareSourceCode,
    buildTechArticle,
    buildWebSite,
    getDocsTopicId,
    getSoftwareApplicationId,
    getTechArticleId,
    markdownToPlainText,
    serializeJsonLd,
} from './structuredData';

const CANONICAL_URL_BASE = 'https://www.ag-grid.com';

describe('buildOrganization', () => {
    test('takes name, url, logo and sameAs from inputs (no @context — supplied by document wrapper)', () => {
        const result = buildOrganization({
            canonicalUrlBase: CANONICAL_URL_BASE,
            name: 'AG Grid',
            logoUrl: `${CANONICAL_URL_BASE}/images/logo.png`,
            sameAs: ['https://github.com/ag-grid/ag-grid', 'https://x.com/ag_grid'],
        });

        expect(result).toEqual({
            '@type': 'Organization',
            '@id': `https://www.ag-grid.com/#organization`,
            name: 'AG Grid',
            url: `${CANONICAL_URL_BASE}/`,
            logo: `${CANONICAL_URL_BASE}/images/logo.png`,
            sameAs: ['https://github.com/ag-grid/ag-grid', 'https://x.com/ag_grid'],
        });
        expect(result['@context']).toBeUndefined();
        expect(result.contactPoint).toBeUndefined();
    });

    test('emits a typed contactPoint array when contactPoints are provided', () => {
        const result = buildOrganization({
            canonicalUrlBase: CANONICAL_URL_BASE,
            name: 'AG Grid',
            logoUrl: `${CANONICAL_URL_BASE}/images/logo.png`,
            sameAs: [],
            contactPoints: [
                {
                    contactType: 'sales',
                    url: `${CANONICAL_URL_BASE}/contact/`,
                    areaServed: 'Worldwide',
                    availableLanguage: 'English',
                },
                {
                    contactType: 'technical support',
                    url: 'https://ag-grid.zendesk.com/',
                    areaServed: 'Worldwide',
                    availableLanguage: 'English',
                },
            ],
        });

        expect(result.contactPoint).toEqual([
            {
                '@type': 'ContactPoint',
                contactType: 'sales',
                url: `${CANONICAL_URL_BASE}/contact/`,
                areaServed: 'Worldwide',
                availableLanguage: 'English',
            },
            {
                '@type': 'ContactPoint',
                contactType: 'technical support',
                url: 'https://ag-grid.zendesk.com/',
                areaServed: 'Worldwide',
                availableLanguage: 'English',
            },
        ]);
    });

    test('emits description and a nested founder Person when provided', () => {
        const result = buildOrganization({
            canonicalUrlBase: CANONICAL_URL_BASE,
            name: 'AG Grid',
            logoUrl: `${CANONICAL_URL_BASE}/images/logo.png`,
            sameAs: ['https://www.wikidata.org/wiki/Q128283374'],
            description: 'AG Grid is the industry-leading JavaScript Data Grid.',
            founder: {
                name: 'Niall Crosby',
                sameAs: ['https://www.wikidata.org/wiki/Q114758691'],
            },
        });

        expect(result.description).toBe('AG Grid is the industry-leading JavaScript Data Grid.');
        expect(result.founder).toEqual({
            '@type': 'Person',
            name: 'Niall Crosby',
            sameAs: ['https://www.wikidata.org/wiki/Q114758691'],
        });
    });

    test('emits legalName, foundingDate and a nested PostalAddress when provided', () => {
        const result = buildOrganization({
            canonicalUrlBase: CANONICAL_URL_BASE,
            name: 'AG Grid',
            logoUrl: `${CANONICAL_URL_BASE}/images/logo.png`,
            sameAs: [],
            legalName: 'AG Grid Ltd',
            foundingDate: '2010-07-19',
            address: {
                streetAddress: '70 Wilson Street',
                addressLocality: 'London',
                postalCode: 'EC2A 2DB',
                addressCountry: 'GB',
            },
        });

        expect(result.legalName).toBe('AG Grid Ltd');
        expect(result.foundingDate).toBe('2010-07-19');
        expect(result.address).toEqual({
            '@type': 'PostalAddress',
            streetAddress: '70 Wilson Street',
            addressLocality: 'London',
            postalCode: 'EC2A 2DB',
            addressCountry: 'GB',
        });
    });

    test('emits a typed identifier array of PropertyValue nodes when identifiers are provided', () => {
        const result = buildOrganization({
            canonicalUrlBase: CANONICAL_URL_BASE,
            name: 'AG Grid',
            logoUrl: `${CANONICAL_URL_BASE}/images/logo.png`,
            sameAs: [],
            identifiers: [
                { propertyID: 'Companies House', value: '07318192' },
                { propertyID: 'VAT', value: 'GB998360167' },
            ],
        });

        expect(result.identifier).toEqual([
            { '@type': 'PropertyValue', propertyID: 'Companies House', value: '07318192' },
            { '@type': 'PropertyValue', propertyID: 'VAT', value: 'GB998360167' },
        ]);
    });

    test('omits description and founder when not provided, and a founder without sameAs has no sameAs key', () => {
        const withoutOptionals = buildOrganization({
            canonicalUrlBase: CANONICAL_URL_BASE,
            name: 'AG Grid',
            logoUrl: `${CANONICAL_URL_BASE}/images/logo.png`,
            sameAs: [],
        });
        expect(withoutOptionals.description).toBeUndefined();
        expect(withoutOptionals.founder).toBeUndefined();
        expect(withoutOptionals.legalName).toBeUndefined();
        expect(withoutOptionals.foundingDate).toBeUndefined();
        expect(withoutOptionals.address).toBeUndefined();
        expect(withoutOptionals.identifier).toBeUndefined();

        const emptyIdentifiers = buildOrganization({
            canonicalUrlBase: CANONICAL_URL_BASE,
            name: 'AG Grid',
            logoUrl: `${CANONICAL_URL_BASE}/images/logo.png`,
            sameAs: [],
            identifiers: [],
        });
        expect(emptyIdentifiers.identifier).toBeUndefined();

        const bareFounder = buildOrganization({
            canonicalUrlBase: CANONICAL_URL_BASE,
            name: 'AG Grid',
            logoUrl: `${CANONICAL_URL_BASE}/images/logo.png`,
            sameAs: [],
            founder: { name: 'Niall Crosby' },
        });
        expect(bareFounder.founder).toEqual({ '@type': 'Person', name: 'Niall Crosby' });
    });
});

describe('buildWebSite', () => {
    test('references the Organization by @id', () => {
        const result = buildWebSite({
            canonicalUrlBase: CANONICAL_URL_BASE,
            name: 'AG Grid',
            description: 'A feature-rich data grid.',
        });

        expect(result['@type']).toBe('WebSite');
        expect(result['@id']).toBe(`${CANONICAL_URL_BASE}/#website`);
        expect(result.publisher).toEqual({ '@id': `https://www.ag-grid.com/#organization` });
        expect(result.inLanguage).toBe('en');
    });
});

describe('canonicalUrlBase normalisation', () => {
    test('a trailing slash on canonicalUrlBase does not duplicate in IDs or URLs', () => {
        const withSlash = buildOrganization({
            canonicalUrlBase: `${CANONICAL_URL_BASE}/`,
            name: 'AG Grid',
            logoUrl: `${CANONICAL_URL_BASE}/images/logo.png`,
            sameAs: [],
        });
        const withoutSlash = buildOrganization({
            canonicalUrlBase: CANONICAL_URL_BASE,
            name: 'AG Grid',
            logoUrl: `${CANONICAL_URL_BASE}/images/logo.png`,
            sameAs: [],
        });

        expect(withSlash).toEqual(withoutSlash);
        expect(withSlash['@id']).toBe('https://www.ag-grid.com/#organization');
        expect(withSlash.url).toBe(`${CANONICAL_URL_BASE}/`);
    });

    test('subpath canonical bases (AG Charts / AG Studio) retain the subpath in IDs and URLs', () => {
        const chartsBase = 'https://www.ag-grid.com/charts';

        const org = buildOrganization({
            canonicalUrlBase: chartsBase,
            name: 'AG Charts',
            logoUrl: `${chartsBase}/images/logo.png`,
            sameAs: [],
        });

        expect(org['@id']).toBe('https://www.ag-grid.com/#organization');
        expect(org.url).toBe('https://www.ag-grid.com/charts/');
    });
});

describe('buildSoftwareApplication', () => {
    test('uses default applicationCategory and operatingSystem when not provided, and omits offers when empty', () => {
        const result = buildSoftwareApplication({
            canonicalUrlBase: CANONICAL_URL_BASE,
            name: 'AG Grid',
            version: '34.0.0',
        });

        expect(result['@type']).toBe('SoftwareApplication');
        expect(result.applicationCategory).toBe('DeveloperApplication');
        expect(result.operatingSystem).toBe('Web Browser');
        expect(result.softwareVersion).toBe('34.0.0');
        expect(result.publisher).toEqual({ '@id': `https://www.ag-grid.com/#organization` });
        expect(result.offers).toBeUndefined();
        expect(result.sameAs).toBeUndefined();
    });

    test('honours caller-supplied applicationCategory, operatingSystem and offers', () => {
        const result = buildSoftwareApplication({
            canonicalUrlBase: CANONICAL_URL_BASE,
            name: 'AG Grid',
            version: '34.0.0',
            applicationCategory: 'BusinessApplication',
            operatingSystem: 'iOS',
            offers: [{ '@type': 'Offer', price: '0', priceCurrency: 'USD' }],
        });

        expect(result.applicationCategory).toBe('BusinessApplication');
        expect(result.operatingSystem).toBe('iOS');
        expect(result.offers).toEqual([{ '@type': 'Offer', price: '0', priceCurrency: 'USD' }]);
    });

    test('emits sameAs entries identifying the application, e.g. its npm package', () => {
        const result = buildSoftwareApplication({
            canonicalUrlBase: CANONICAL_URL_BASE,
            name: 'AG Grid',
            version: '34.0.0',
            sameAs: ['https://www.npmjs.com/package/ag-grid-community'],
        });

        expect(result.sameAs).toEqual(['https://www.npmjs.com/package/ag-grid-community']);

        const emptySameAs = buildSoftwareApplication({
            canonicalUrlBase: CANONICAL_URL_BASE,
            name: 'AG Grid',
            version: '34.0.0',
            sameAs: [],
        });
        expect(emptySameAs.sameAs).toBeUndefined();
    });
});

describe('buildTechArticle', () => {
    test('always links isPartOf to WebSite and publisher to Organization', () => {
        const pageUrl = `${CANONICAL_URL_BASE}/react-data-grid/getting-started/`;
        const result = buildTechArticle({
            canonicalUrlBase: CANONICAL_URL_BASE,
            pageUrl,
            title: 'Getting Started',
            description: 'Get started with AG Grid for React.',
        });

        expect(result['@type']).toBe('TechArticle');
        expect(result['@id']).toBe(`${pageUrl}#article`);
        expect(result.headline).toBe('Getting Started');
        expect(result.url).toBe(pageUrl);
        expect(result.mainEntityOfPage).toEqual({ '@type': 'WebPage', '@id': pageUrl });
        expect(result.isPartOf).toEqual({ '@id': `${CANONICAL_URL_BASE}/#website` });
        expect(result.publisher).toEqual({ '@id': `https://www.ag-grid.com/#organization` });
        expect(result.about).toBeUndefined();
        expect(result.keywords).toBeUndefined();
        expect(result.dependencies).toBeUndefined();
    });

    test('adds the docs topic to isPartOf alongside the WebSite when topicId is provided', () => {
        const pageUrl = `${CANONICAL_URL_BASE}/react-data-grid/getting-started/`;
        const topicId = getDocsTopicId(CANONICAL_URL_BASE, 'getting-started');
        const result = buildTechArticle({
            canonicalUrlBase: CANONICAL_URL_BASE,
            pageUrl,
            title: 'Getting Started',
            description: 'Get started with AG Grid for React.',
            topicId,
        });

        expect(result.isPartOf).toEqual([{ '@id': `${CANONICAL_URL_BASE}/#website` }, { '@id': topicId }]);
    });

    test('emits keywords as a list and dependencies as comma-separated text', () => {
        const result = buildTechArticle({
            canonicalUrlBase: CANONICAL_URL_BASE,
            pageUrl: `${CANONICAL_URL_BASE}/react-data-grid/getting-started/`,
            title: 'Getting Started',
            description: 'Get started with AG Grid for React.',
            keywords: ['React', 'React Data Grid'],
            dependencies: ['ag-grid-react', 'ag-grid-enterprise'],
        });

        expect(result.keywords).toEqual(['React', 'React Data Grid']);
        expect(result.dependencies).toBe('ag-grid-react, ag-grid-enterprise');
    });

    test('emits an about reference when aboutEntityId is provided', () => {
        const pageUrl = `${CANONICAL_URL_BASE}/react-data-grid/getting-started/`;
        const result = buildTechArticle({
            canonicalUrlBase: CANONICAL_URL_BASE,
            pageUrl,
            title: 'Getting Started',
            description: 'Get started with AG Grid for React.',
            aboutEntityId: getSoftwareApplicationId(CANONICAL_URL_BASE),
        });

        expect(result.about).toEqual({ '@id': `${CANONICAL_URL_BASE}/#software-application` });
    });

    test('getTechArticleId matches the @id it produces', () => {
        const pageUrl = `${CANONICAL_URL_BASE}/react-data-grid/getting-started/`;
        const result = buildTechArticle({
            canonicalUrlBase: CANONICAL_URL_BASE,
            pageUrl,
            title: 'Getting Started',
            description: 'Get started with AG Grid for React.',
        });

        expect(getTechArticleId(pageUrl)).toBe(result['@id']);
    });
});

describe('buildSoftwareSourceCode', () => {
    test('names the example, sets programmingLanguage and codeSampleType, and omits about when not provided', () => {
        const pageUrl = `${CANONICAL_URL_BASE}/react-data-grid/filtering/`;
        const result = buildSoftwareSourceCode({
            pageUrl,
            exampleName: 'simple-filter',
            programmingLanguage: 'TypeScript',
        });

        expect(result).toEqual({
            '@type': 'SoftwareSourceCode',
            '@id': `${pageUrl}#source-code-simple-filter`,
            name: 'simple-filter',
            programmingLanguage: 'TypeScript',
            codeSampleType: 'full',
            url: pageUrl,
        });
        expect(result.about).toBeUndefined();
        expect(result.text).toBeUndefined();
    });

    test('links to the TechArticle it illustrates via about, and keys @id per example', () => {
        const pageUrl = `${CANONICAL_URL_BASE}/react-data-grid/filtering/`;
        const articleId = getTechArticleId(pageUrl);

        const first = buildSoftwareSourceCode({
            pageUrl,
            exampleName: 'simple-filter',
            programmingLanguage: 'TypeScript',
            aboutEntityId: articleId,
        });
        const second = buildSoftwareSourceCode({
            pageUrl,
            exampleName: 'custom-filter',
            programmingLanguage: 'TypeScript',
            aboutEntityId: articleId,
        });

        expect(first.about).toEqual({ '@id': articleId });
        expect(second.about).toEqual({ '@id': articleId });
        expect(first['@id']).not.toBe(second['@id']);
    });

    test('emits runtimePlatform when provided', () => {
        const result = buildSoftwareSourceCode({
            pageUrl: `${CANONICAL_URL_BASE}/react-data-grid/filtering/`,
            exampleName: 'simple-filter',
            programmingLanguage: 'TypeScript',
            runtimePlatform: 'React',
        });

        expect(result.runtimePlatform).toBe('React');
    });
});

describe('buildDocsTopic', () => {
    test('uses the same framework-neutral @id for every variant and lists each variant article in hasPart', () => {
        const variantPageUrls = ['react', 'angular'].map(
            (framework) => `${CANONICAL_URL_BASE}/${framework}-data-grid/column-definitions/`
        );
        const result = buildDocsTopic({
            canonicalUrlBase: CANONICAL_URL_BASE,
            pageName: 'column-definitions',
            name: 'Column Definitions',
            variantPageUrls,
        });

        expect(result).toEqual({
            '@type': 'CreativeWork',
            '@id': `${CANONICAL_URL_BASE}/#docs-topic-column-definitions`,
            name: 'Column Definitions',
            inLanguage: 'en',
            isPartOf: { '@id': `${CANONICAL_URL_BASE}/#website` },
            hasPart: variantPageUrls.map((pageUrl) => ({ '@id': getTechArticleId(pageUrl) })),
        });
        expect(result['@id']).toBe(getDocsTopicId(CANONICAL_URL_BASE, 'column-definitions'));
    });
});

describe('buildBreadcrumbList', () => {
    test('numbers ListItem positions starting from 1', () => {
        const pageUrl = `${CANONICAL_URL_BASE}/react-data-grid/getting-started/`;
        const result = buildBreadcrumbList({
            pageUrl,
            items: [
                { name: 'Home', url: `${CANONICAL_URL_BASE}/` },
                { name: 'React Data Grid', url: `${CANONICAL_URL_BASE}/react-data-grid/` },
                { name: 'Getting Started', url: pageUrl },
            ],
        });

        expect(result['@type']).toBe('BreadcrumbList');
        expect(result['@id']).toBe(`${pageUrl}#breadcrumb`);
        expect(result.itemListElement).toEqual([
            { '@type': 'ListItem', position: 1, name: 'Home', item: `${CANONICAL_URL_BASE}/` },
            {
                '@type': 'ListItem',
                position: 2,
                name: 'React Data Grid',
                item: `${CANONICAL_URL_BASE}/react-data-grid/`,
            },
            { '@type': 'ListItem', position: 3, name: 'Getting Started', item: pageUrl },
        ]);
    });
});

describe('buildSiteNavigationElement', () => {
    test('emits parallel name/url arrays and links to the WebSite by @id', () => {
        const result = buildSiteNavigationElement({
            canonicalUrlBase: CANONICAL_URL_BASE,
            items: [
                { name: 'Demos', url: `${CANONICAL_URL_BASE}/example/` },
                { name: 'Pricing', url: `${CANONICAL_URL_BASE}/license-pricing/` },
            ],
        });

        expect(result).toEqual({
            '@type': 'SiteNavigationElement',
            '@id': `${CANONICAL_URL_BASE}/#site-navigation`,
            name: ['Demos', 'Pricing'],
            url: [`${CANONICAL_URL_BASE}/example/`, `${CANONICAL_URL_BASE}/license-pricing/`],
            isPartOf: { '@id': `${CANONICAL_URL_BASE}/#website` },
        });
    });
});

describe('buildContactPage', () => {
    test('references the Organization and WebSite by @id rather than duplicating them', () => {
        const pageUrl = `${CANONICAL_URL_BASE}/contact/`;
        const result = buildContactPage({
            canonicalUrlBase: CANONICAL_URL_BASE,
            pageUrl,
            name: 'Contact AG Grid',
        });

        expect(result).toEqual({
            '@type': 'ContactPage',
            '@id': `${pageUrl}#contact-page`,
            url: pageUrl,
            name: 'Contact AG Grid',
            isPartOf: { '@id': `${CANONICAL_URL_BASE}/#website` },
            mainEntity: { '@id': `https://www.ag-grid.com/#organization` },
        });
    });
});

describe('buildJsonLdDocument', () => {
    test('inlines a single node under @context (no @graph wrapper)', () => {
        const node = { '@type': 'Thing', name: 'AG Grid' };

        const result = buildJsonLdDocument([node]);

        expect(result).toEqual({
            '@context': 'https://schema.org',
            '@type': 'Thing',
            name: 'AG Grid',
        });
        expect(result['@graph']).toBeUndefined();
    });

    test('wraps multiple nodes in a single @graph with a shared @context', () => {
        const org = { '@type': 'Organization', name: 'AG Grid' };
        const site = { '@type': 'WebSite', name: 'ag-grid.com' };

        const result = buildJsonLdDocument([org, site]);

        expect(result).toEqual({
            '@context': 'https://schema.org',
            '@graph': [org, site],
        });
    });
});

describe('serializeJsonLd', () => {
    test('produces valid JSON', () => {
        const data = { '@type': 'Thing', name: 'AG Grid' };

        const serialised = serializeJsonLd(data);

        expect(JSON.parse(serialised)).toEqual(data);
    });

    test('escapes </script> sequences to prevent script tag injection', () => {
        const data = {
            '@type': 'Thing',
            description: 'Some text </script><script>alert(1)</script>',
        };

        const serialised = serializeJsonLd(data);

        expect(serialised).not.toContain('</script>');
        expect(serialised).toContain('<\\/script>');
        expect(JSON.parse(serialised)).toEqual(data);
    });
});

describe('buildAgGridOrganization', () => {
    test('emits the AG Grid Ltd company node under the grid @id', () => {
        const result = buildAgGridOrganization();

        expect(result).toMatchObject({
            '@type': 'Organization',
            '@id': 'https://www.ag-grid.com/#organization',
            name: 'AG Grid',
            url: 'https://www.ag-grid.com/',
            legalName: 'AG Grid Ltd',
            sameAs: expect.arrayContaining(['https://www.wikidata.org/wiki/Q128283374']),
        });
        expect(result.contactPoint).toHaveLength(2);
    });

    // SE-71: the Wikidata link, founder and company facts
    test('emits the company facts, the founder tied to Wikidata, and the company registry identifiers', () => {
        const result = buildAgGridOrganization();

        expect(result).toMatchObject({
            foundingDate: '2010-07-19',
            founder: {
                '@type': 'Person',
                name: 'Niall Crosby',
                sameAs: ['https://www.wikidata.org/wiki/Q114758691'],
            },
            address: {
                '@type': 'PostalAddress',
                streetAddress: '70 Wilson Street',
                addressLocality: 'London',
                postalCode: 'EC2A 2DB',
                addressCountry: 'GB',
            },
            identifier: [
                { '@type': 'PropertyValue', propertyID: 'Companies House', value: '07318192' },
                { '@type': 'PropertyValue', propertyID: 'VAT', value: 'GB998360167' },
            ],
        });
    });

    test('every sameAs, logo and contact URL is absolute https', () => {
        const result = buildAgGridOrganization();
        const urls = [
            result.logo,
            ...(result.sameAs as string[]),
            ...(result.contactPoint as { url: string }[]).map((point) => point.url),
        ];

        for (const url of urls) {
            expect(url).toMatch(/^https:\/\/[^/]+\//);
        }
    });
});

describe('markdownToPlainText', () => {
    test('strips emphasis and links but keeps the text of inline code as written', () => {
        expect(
            markdownToPlainText(
                'Set **tree data** with [the option](./tree-data/): `treeDataChildrenField="__children"` and `my_field_name`.'
            )
        ).toBe('Set tree data with the option: treeDataChildrenField="__children" and my_field_name.');
    });
});
