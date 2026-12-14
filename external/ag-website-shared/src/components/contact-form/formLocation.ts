import type { ContactFormLocation } from './ContactForm';

interface SiteFormLocations {
    contactPage: ContactFormLocation;
    pricingPage: ContactFormLocation;
}

const GRID_FORM_LOCATIONS: SiteFormLocations = {
    contactPage: 'Grid Contact page',
    pricingPage: 'Grid pricing page',
};

const FORM_LOCATIONS_BY_LIBRARY: Record<string, SiteFormLocations | undefined> = {
    grid: GRID_FORM_LOCATIONS,
    charts: { contactPage: 'Charts Contact page', pricingPage: 'Charts pricing page' },
    studio: { contactPage: 'Studio Contact page', pricingPage: 'Studio pricing page' },
};

function formLocationsFor(library: string): SiteFormLocations {
    return FORM_LOCATIONS_BY_LIBRARY[library] ?? GRID_FORM_LOCATIONS;
}

export function contactPageFormLocation(library: string): ContactFormLocation {
    return formLocationsFor(library).contactPage;
}

export function pricingPageFormLocation(library: string): ContactFormLocation {
    return formLocationsFor(library).pricingPage;
}
