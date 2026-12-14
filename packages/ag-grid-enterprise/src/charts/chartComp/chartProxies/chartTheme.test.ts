import { isStockTheme, migrateThemeName } from './chartTheme';

describe('isStockTheme', () => {
    test.each([
        'ag-default',
        'ag-default-dark',
        'ag-sheets',
        'ag-sheets-dark',
        'ag-polychroma',
        'ag-polychroma-dark',
        'ag-vivid',
        'ag-vivid-dark',
        'ag-material',
        'ag-material-dark',
        'ag-financial',
        'ag-financial-dark',
        'ag-opal',
        'ag-opal-dark',
        'ag-opal-financial',
        'ag-opal-financial-dark',
    ])('%s is a stock theme', (themeName) => {
        expect(isStockTheme(themeName)).toBe(true);
    });

    test.each(['my-custom', 'ag-accessible', 'constructor', 'toString', '__proto__', ''])(
        '%j is not a stock theme',
        (themeName) => {
            expect(isStockTheme(themeName)).toBe(false);
        }
    );
});

describe('migrateThemeName', () => {
    test.each([
        ['ag-accessible', 'ag-opal'],
        ['ag-accessible-dark', 'ag-opal-dark'],
        ['ag-accessible-financial', 'ag-opal-financial'],
        ['ag-accessible-financial-dark', 'ag-opal-financial-dark'],
    ])('maps the renamed stock theme %s to %s', (oldName, newName) => {
        expect(migrateThemeName(oldName)).toBe(newName);
    });

    test.each(['ag-default', 'ag-opal', 'my-custom', 'constructor', ''])('leaves %j unchanged', (themeName) => {
        expect(migrateThemeName(themeName)).toBe(themeName);
    });

    test('keeps an old stock theme name that a custom theme is registered under', () => {
        expect(migrateThemeName('ag-accessible', { 'ag-accessible': { baseTheme: 'ag-default' } })).toBe(
            'ag-accessible'
        );
    });
});
