import {
    extractDevValidationsArgs,
    getFetchedDataType,
    getFetchedRowType,
    getTypeImports,
    getVanillaDevValidationsPreamble,
    removeModuleRegistration,
} from './parser-utils';

describe('dev validations guard', () => {
    const guarded = (call: string) =>
        `if (process.env.NODE_ENV !== 'production') {\n    // Enable extended validations only for development\n    ${call};\n}\n\nconst x = 1;\n`;

    it('strips a bare guard and builds a bare preamble', () => {
        const code = guarded('agGrid.enableDevValidations()');
        expect(removeModuleRegistration(code)).toBe('\nconst x = 1;\n');
        expect(extractDevValidationsArgs(code)).toBe('');
        expect(getVanillaDevValidationsPreamble(extractDevValidationsArgs(code))).toBe(
            '// Enable extended validations only for development\nagGrid.enableDevValidations();'
        );
    });

    it('strips a guard with { debug: true } and keeps the args in the preamble', () => {
        const code = guarded('agGrid.enableDevValidations({ debug: true })');
        expect(removeModuleRegistration(code)).toBe('\nconst x = 1;\n');
        expect(extractDevValidationsArgs(code)).toBe('{ debug: true }');
        expect(getVanillaDevValidationsPreamble(extractDevValidationsArgs(code))).toBe(
            '// Enable extended validations only for development\nagGrid.enableDevValidations({ debug: true });'
        );
    });

    it('strips a guard with { showOverlayOn: [] } preceded by a comment line', () => {
        const code = `// The overlay is turned off.\n${guarded('agGrid.enableDevValidations({ showOverlayOn: [] })')}`;
        const stripped = removeModuleRegistration(code);
        expect(stripped).toBe('\nconst x = 1;\n');
        expect(stripped).not.toContain('process.env');
        expect(extractDevValidationsArgs(code)).toBe('{ showOverlayOn: [] }');
    });

    it('keeps multi-line args containing a commented-out option', () => {
        const code = guarded('enableDevValidations({\n        // debug: true\n    })');
        expect(removeModuleRegistration(code)).toBe('\nconst x = 1;\n');
        expect(extractDevValidationsArgs(code)).toBe('{\n        // debug: true\n    }');
    });

    it('returns empty args when there is no guard', () => {
        expect(extractDevValidationsArgs('const x = 1;')).toBe('');
    });
});

describe('getTypeImports', () => {
    it('imports grid types from ag-grid-community and chart types from ag-charts-community', () => {
        expect(getTypeImports(['ColDef', 'AgChartThemeOverrides', 'GridApi'])).toEqual([
            { module: "'ag-grid-community'", isNamespaced: false, imports: ['ColDef', 'GridApi'] },
            { module: "'ag-charts-community'", isNamespaced: false, imports: ['AgChartThemeOverrides'] },
        ]);
    });
});

describe('getFetchedRowType', () => {
    const data = { url: "'rows.json'", callback: '' };

    it("uses the grid's row type when the callback declares no data type", () => {
        expect(getFetchedRowType(data, 'IOlympicData')).toBe('IOlympicData');
    });

    it.each(['IAccount[]', 'Array<IAccount>'])('uses the element type of the declared array %s', (dataType) => {
        expect(getFetchedRowType({ ...data, dataType }, 'IOlympicData')).toBe('IAccount');
    });

    it('keeps any when the callback declares any', () => {
        expect(getFetchedRowType({ ...data, dataType: 'any' }, 'IOlympicData')).toBe('any');
    });

    it('has no row type when the callback declares a named type, such as an alias, so it is fetched explicitly', () => {
        expect(getFetchedRowType({ ...data, dataType: 'Rows' }, 'IOlympicData')).toBeUndefined();
    });
});

describe('getFetchedDataType', () => {
    const data = { url: "'rows.json'", callback: '' };

    it("uses an array of the grid's rows when the callback declares no data type", () => {
        expect(getFetchedDataType(data, 'IOlympicData')).toBe('IOlympicData[]');
    });

    it('keeps the type the callback declares in full', () => {
        expect(getFetchedDataType({ ...data, dataType: 'IAccountResponse' }, 'IOlympicData')).toBe('IAccountResponse');
    });
});
