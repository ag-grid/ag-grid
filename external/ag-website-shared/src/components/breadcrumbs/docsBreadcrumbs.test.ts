import { withDocsVersion } from './docsBreadcrumbs';

const ROOT = { name: 'AG Grid', url: '/' };
const FRAMEWORK = { name: 'React Data Grid', url: '/react-data-grid/' };
const PAGE = { name: 'Aggregation', url: '/react-data-grid/aggregation/' };

describe('withDocsVersion', () => {
    test('notes the version after the framework step', () => {
        expect(withDocsVersion([ROOT, FRAMEWORK, PAGE], '37.0.0')).toEqual([
            ROOT,
            { ...FRAMEWORK, note: '(v37.0.0)' },
            PAGE,
        ]);
    });

    test('notes the version after the page where the trail has no framework step', () => {
        const quickStart = { name: 'Quick Start', url: '/javascript-data-grid/getting-started/' };

        expect(withDocsVersion([ROOT, quickStart], '37.0.0')).toEqual([ROOT, { ...quickStart, note: '(v37.0.0)' }]);
    });

    test('leaves the trail alone without a version', () => {
        expect(withDocsVersion([ROOT, FRAMEWORK, PAGE], undefined)).toEqual([ROOT, FRAMEWORK, PAGE]);
    });
});
