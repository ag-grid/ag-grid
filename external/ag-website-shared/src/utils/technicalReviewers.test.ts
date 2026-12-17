import { getOrganizationId } from '@ag-website-shared/utils/structuredData';

import { buildTechnicalReviewStructuredData, getAuthorPageUrl, getPersonId } from './technicalReviewers';

describe('buildTechnicalReviewStructuredData', () => {
    const pageUrl = 'https://www.ag-grid.com/example-page/';
    const [webPage, person] = buildTechnicalReviewStructuredData({ pageUrl, reviewer: 'james' });

    it('credits the reviewer on the page by Person @id, not inline', () => {
        expect(webPage).toEqual({
            '@type': 'WebPage',
            '@id': pageUrl,
            url: pageUrl,
            reviewedBy: { '@id': 'https://www.ag-grid.com/blog/author/james/#person' },
        });
    });

    it('emits the Person under the author-page @id', () => {
        expect(person).toEqual({
            '@type': 'Person',
            '@id': getPersonId('james'),
            name: 'James Swinton-Bland',
            jobTitle: 'Developer Relations Lead',
            url: getAuthorPageUrl('james'),
            worksFor: { '@id': getOrganizationId() },
        });
    });
});

describe('getAuthorPageUrl', () => {
    it('points at the production blog author page on the AG Grid site', () => {
        expect(getAuthorPageUrl('james')).toBe('https://www.ag-grid.com/blog/author/james/');
    });
});
