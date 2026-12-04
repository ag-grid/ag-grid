import { contactPageFormLocation, pricingPageFormLocation } from './formLocation';

describe('contactPageFormLocation', () => {
    it.each([
        ['grid', 'Grid Contact page'],
        ['charts', 'Charts Contact page'],
        ['studio', 'Studio Contact page'],
    ])('reports the %s contact page as "%s"', (library, expected) => {
        expect(contactPageFormLocation(library)).toBe(expected);
    });

    it('falls back to the Grid location for an unknown library', () => {
        expect(contactPageFormLocation('unknown')).toBe('Grid Contact page');
    });
});

describe('pricingPageFormLocation', () => {
    it.each([
        ['grid', 'Grid pricing page'],
        ['charts', 'Charts pricing page'],
        ['studio', 'Studio pricing page'],
    ])('reports the %s pricing page as "%s"', (library, expected) => {
        expect(pricingPageFormLocation(library)).toBe(expected);
    });

    it('falls back to the Grid location for an unknown library', () => {
        expect(pricingPageFormLocation('unknown')).toBe('Grid pricing page');
    });
});
