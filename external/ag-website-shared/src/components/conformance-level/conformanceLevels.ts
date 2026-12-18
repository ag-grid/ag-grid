/** Conformance levels used in the Accessibility Conformance Report (VPAT) tables. */
export const CONFORMANCE_LEVELS = [
    'Supports',
    'Partially Supports',
    'Does Not Support',
    'Not Applicable',
    'Not Evaluated',
    'See remarks',
] as const;

export type ConformanceLevel = (typeof CONFORMANCE_LEVELS)[number];
