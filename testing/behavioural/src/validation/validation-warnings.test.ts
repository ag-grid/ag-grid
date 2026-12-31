import { GridColumns, GridRows, TestGridsManager, waitForMissingModuleReports } from 'ag-test-utils';
import type { MockInstance } from 'vitest';

import type { ColGroupDef, GridOptions } from 'ag-grid-community';
import { ClientSideRowModelModule, EventApiModule, ValidationModule, enableDevValidations } from 'ag-grid-community';
import { ServerSideRowModelModule } from 'ag-grid-enterprise';

describe('ag-grid validation warnings', () => {
    const gridsManager = new TestGridsManager({
        modules: [ClientSideRowModelModule, ValidationModule],
    });
    let consoleWarnSpy: MockInstance;

    beforeEach(() => {
        // This file asserts on validation diagnostics; the global throw-on-validation must be off here.
        enableDevValidations({ throwOn: [] });
        consoleWarnSpy = vitest.spyOn(console, 'warn').mockImplementation(() => {});
        gridsManager.reset();
    });

    afterEach(() => {
        gridsManager.reset();
        consoleWarnSpy.mockRestore();
    });

    test.each(['hover', 'focus', 'hoverOrFocus', 'hoverAnddFocus'])(
        'validates tooltipTrigger: %s',
        (tooltipTrigger) => {
            const options: GridOptions = { columnDefs: [], rowData: [] };
            Object.assign(options, { tooltipTrigger });
            gridsManager.createGrid('tooltip-trigger', options);

            if (tooltipTrigger === 'hoverAnddFocus') {
                expect(consoleWarnSpy).toHaveBeenCalledWith(
                    expect.stringContaining('warning #320'),
                    expect.stringContaining('tooltipTrigger'),
                    expect.any(String)
                );
            } else {
                expect(consoleWarnSpy).not.toHaveBeenCalled();
            }
        }
    );

    test.each([
        ['tooltipPosition', 'above', 320],
        ['tooltipAnchor', 'mouse', 320],
        ['tooltipOffset', -1, 317],
        ['tooltipInteraction', 'true', 314],
    ] as const)('validates %s: %s', (property, value, warning) => {
        gridsManager.createGrid('tooltip-placement', { columnDefs: [], rowData: [], [property]: value });
        expect(consoleWarnSpy).toHaveBeenCalledWith(
            expect.stringContaining(`warning #${warning}`),
            expect.stringContaining(property),
            expect.any(String)
        );
    });

    test('names every tooltip position when tooltipPosition is invalid', () => {
        const options: GridOptions = { columnDefs: [], rowData: [] };
        Object.assign(options, { tooltipPosition: 'above' });
        gridsManager.createGrid('tooltip-placement', options);
        expect(consoleWarnSpy).toHaveBeenCalledWith(
            expect.any(String),
            expect.stringContaining(
                '[top, top-start, top-end, bottom, bottom-start, bottom-end, left, left-start, left-end, right, right-start, right-end]'
            ),
            expect.any(String)
        );
    });

    test.each([NaN, Infinity, -Infinity])('rejects a non-finite tooltipOffset: %s', (tooltipOffset) => {
        gridsManager.createGrid('tooltip-offset', { columnDefs: [], rowData: [], tooltipOffset });
        expect(consoleWarnSpy).toHaveBeenCalledWith(
            expect.any(String),
            expect.stringContaining('tooltipOffset: value should be a finite number'),
            expect.any(String)
        );
    });

    test.each([
        { offset: { vertical: -1, horizontal: 2 }, property: 'tooltipOffset.vertical' },
        { offset: { vertical: 2, horizontal: Infinity }, property: 'tooltipOffset.horizontal' },
        { offset: { horizontal: 2 }, property: 'tooltipOffset.vertical' },
    ])('validates axis offsets: $property', ({ offset, property }) => {
        const options: GridOptions = { columnDefs: [], rowData: [] };
        Object.assign(options, { tooltipOffset: offset });
        gridsManager.createGrid('tooltip-offset', options);
        expect(consoleWarnSpy).toHaveBeenCalledWith(
            expect.any(String),
            expect.stringContaining(property),
            expect.any(String)
        );
    });

    test.each([true, false, () => true, () => false])('accepts tooltipInteraction: %s', (tooltipInteraction) => {
        gridsManager.createGrid('tooltip-interaction', { columnDefs: [], rowData: [], tooltipInteraction });
        expect(consoleWarnSpy).not.toHaveBeenCalled();
    });

    test('accepts tooltip placement values and callbacks', () => {
        const api = gridsManager.createGrid('tooltip-placement', {
            columnDefs: [],
            rowData: [],
            tooltipPosition: 'left-end',
            tooltipAnchor: 'pointer',
            tooltipOffset: 0,
        });
        api.setGridOption('tooltipPosition', () => undefined);
        api.setGridOption('tooltipOffset', { vertical: 0, horizontal: 12 });
        expect(consoleWarnSpy).not.toHaveBeenCalled();
    });

    test('validates loadingRows rowCount and accepts runtime configuration updates', () => {
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: [{ field: 'a' }],
            loading: true,
            loadingRows: { rowCount: 0 },
        });

        expect(consoleWarnSpy).toHaveBeenCalledWith(
            expect.any(String),
            expect.stringContaining('loadingRows.rowCount: value should be an integer greater than or equal to 1'),
            expect.any(String)
        );
        expect(api.getDisplayedRowCount()).toBe(10);

        consoleWarnSpy.mockClear();
        api.setGridOption('loadingRows', { rowCount: 3 });
        expect(api.getDisplayedRowCount()).toBe(3);
        expect(consoleWarnSpy).not.toHaveBeenCalled();
    });

    describe('invalid property names', () => {
        test('warns for unknown gridOptions properties', () => {
            gridsManager.createGrid('myGrid', {
                columnDefs: [],
                rowData: [],
                ['notARealOption' as any]: true,
            });

            expect(consoleWarnSpy).toHaveBeenCalledWith(
                expect.stringContaining('warning #307'),
                expect.stringContaining('Invalid `gridOptions` property `notARealOption`'),
                expect.any(String)
            );
        });

        test('includes docs URL after invalid property warning', () => {
            gridsManager.createGrid('myGrid', {
                columnDefs: [],
                rowData: [],
                ['notARealOption' as any]: true,
            });

            expect(consoleWarnSpy).toHaveBeenCalledWith(
                expect.stringContaining('warning #310'),
                expect.stringContaining('One or more `gridOptions` properties are not recognised.'),
                expect.any(String)
            );
        });

        test('warns for unknown colDef properties', () => {
            gridsManager.createGrid('myGrid', {
                defaultColDef: { cellDataType: false },
                columnDefs: [{ field: 'a', ['notAColProp' as any]: true }],
                rowData: [{ a: 1 }],
            });

            expect(consoleWarnSpy).toHaveBeenCalledWith(
                expect.stringContaining('warning #307'),
                expect.stringContaining('Invalid `colDef` property `notAColProp`'),
                expect.any(String)
            );
        });

        test('warns for unknown column group definition properties', () => {
            const group: ColGroupDef = Object.assign(
                { groupId: 'g', children: [{ field: 'a' }] },
                { notAGroupProp: true }
            );
            gridsManager.createGrid('myGrid', {
                defaultColDef: { cellDataType: false },
                columnDefs: [group],
                rowData: [{ a: 1 }],
            });

            expect(consoleWarnSpy).toHaveBeenCalledWith(
                expect.stringContaining('warning #307'),
                expect.stringContaining('property `notAGroupProp`'),
                expect.any(String)
            );
        });

        test('warns only once per property name across multiple calls', async () => {
            const api = gridsManager.createGrid('myGrid', {
                defaultColDef: { cellDataType: false },
                columnDefs: [{ field: 'a', ['fakeColProp' as any]: 1 }],
                rowData: [{ a: 1 }],
            });
            await new GridColumns(api, `warns only once per property name across multiple calls setup`).checkColumns(
                `
                    CENTER
                    └── a "A" width:200
                `
            );
            await new GridRows(api, `warns only once per property name across multiple calls setup`).check(`
                ROOT id:ROOT_NODE_ID
                └── LEAF id:0 a:1
            `);

            const invalidPropWarnings = () =>
                consoleWarnSpy.mock.calls.filter((args) =>
                    args.join(' ').includes('Invalid `colDef` property `fakeColProp`')
                );

            expect(invalidPropWarnings()).toHaveLength(1);

            // Update colDefs with the same unknown property — should not warn again
            api.setGridOption('columnDefs', [{ field: 'a', ['fakeColProp' as any]: 2 }]);
            await new GridColumns(
                api,
                `warns only once per property name across multiple calls after setGridOption columnDefs`
            ).checkColumns(`
                CENTER
                └── a "A" width:200
            `);
            await new GridRows(
                api,
                `warns only once per property name across multiple calls after setGridOption columnDefs`
            ).check(`
                ROOT id:ROOT_NODE_ID
                └── LEAF id:0 a:1
            `);

            expect(invalidPropWarnings()).toHaveLength(1);
        });
    });

    test('suppressPropertyNamesCheck no longer silences unknown-property warnings and is itself reported', () => {
        gridsManager.createGrid('myGrid', {
            columnDefs: [],
            rowData: [],
            suppressPropertyNamesCheck: true,
            notARealOption: 1,
        } as GridOptions);

        const invalidPropWarnings = (name: string) =>
            consoleWarnSpy.mock.calls.filter((args) =>
                args.join(' ').includes(`Invalid \`gridOptions\` property \`${name}\``)
            );
        expect(invalidPropWarnings('notARealOption')).toHaveLength(1);
        expect(invalidPropWarnings('suppressPropertyNamesCheck')).toHaveLength(1);
    });

    describe('deprecation warnings', () => {
        test('warns for deprecated gridOptions properties', () => {
            gridsManager.createGrid('myGrid', {
                columnDefs: [],
                rowData: [],
                suppressLoadingOverlay: true,
            } as GridOptions);

            expect(consoleWarnSpy).toHaveBeenCalledWith(
                expect.stringContaining('warning #306'),
                expect.stringContaining('`suppressLoadingOverlay` is deprecated'),
                expect.any(String)
            );
        });

        test('warns only once for same deprecated property', async () => {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [],
                rowData: [],
                suppressLoadingOverlay: true,
            } as GridOptions);
            await new GridColumns(api, `warns only once for same deprecated property setup`).checkColumns(``);
            await new GridRows(api, `warns only once for same deprecated property setup`).check(`
                ROOT id:ROOT_NODE_ID
            `);

            const deprecationWarnings = () =>
                consoleWarnSpy.mock.calls.filter((args) =>
                    args.join(' ').includes('`suppressLoadingOverlay` is deprecated')
                );

            expect(deprecationWarnings()).toHaveLength(1);

            // Re-process with same option — should not warn again
            api.updateGridOptions({ suppressLoadingOverlay: true } as GridOptions);

            expect(deprecationWarnings()).toHaveLength(1);
            await new GridRows(api, `warns only once for same deprecated property final state`).check(`
                ROOT id:ROOT_NODE_ID
            `);
        });
    });

    describe('deprecated event listeners', () => {
        const eventGridsManager = new TestGridsManager({
            modules: [ClientSideRowModelModule, EventApiModule, ValidationModule],
        });

        beforeEach(() => eventGridsManager.reset());
        afterEach(() => eventGridsManager.reset());

        const deprecationWarnings = (name: string) =>
            consoleWarnSpy.mock.calls.filter((args) => args.join(' ').includes(`\`${name}\` is deprecated`));

        test('api.addEventListener warns once for a deprecated event', () => {
            const api = eventGridsManager.createGrid('myGrid', { columnDefs: [], rowData: [] });

            api.addEventListener('columnEverythingChanged', () => {});
            api.addEventListener('columnEverythingChanged', () => {});

            expect(consoleWarnSpy).toHaveBeenCalledWith(
                expect.stringContaining('warning #306'),
                expect.stringContaining('`columnEverythingChanged` is deprecated'),
                expect.any(String)
            );
            expect(deprecationWarnings('columnEverythingChanged')).toHaveLength(1);
        });

        test.each([
            ['columnEverythingChanged', 'Either use `displayedColumnsChanged`'],
            ['rangeSelectionChanged', 'Use `cellSelectionChanged` instead'],
        ] as const)('the %s warning names replacement events, not grid options', (eventType, replacement) => {
            const api = eventGridsManager.createGrid('myGrid', { columnDefs: [], rowData: [] });

            api.addEventListener(eventType, () => {});

            const [warning] = consoleWarnSpy.mock.calls.filter((args) => args.join(' ').includes(`\`${eventType}\``));
            expect(warning.join(' ')).toContain(replacement);
            expect(warning.join(' ')).not.toMatch(/\bon[A-Z]/);
        });

        test('api.addEventListener does not warn for a non-deprecated event', () => {
            const api = eventGridsManager.createGrid('myGrid', { columnDefs: [], rowData: [] });

            api.addEventListener('displayedColumnsChanged', () => {});

            expect(consoleWarnSpy).not.toHaveBeenCalled();
        });
    });

    describe('module validation with mixed row model registrations', () => {
        const mixedModulesGridsManager = new TestGridsManager({
            modules: [ClientSideRowModelModule, ServerSideRowModelModule, ValidationModule],
        });
        let consoleErrorSpy: MockInstance;

        beforeEach(() => {
            consoleErrorSpy = vitest.spyOn(console, 'error').mockImplementation(() => {});
            mixedModulesGridsManager.reset();
        });

        afterEach(() => {
            mixedModulesGridsManager.reset();
            consoleErrorSpy.mockRestore();
        });

        test('errors when rowSelection is used on client-side grid but RowSelectionModule is not registered, even when ServerSideRowModelModule is registered', async () => {
            // Regression: ServerSideRowModelModule internally depends on SharedRowSelectionModule.
            // Before the fix, registering SSRM caused SharedRowSelectionModule to be stored under
            // 'all' row models, suppressing the validation error for client-side grids.
            mixedModulesGridsManager.createGrid('myGrid', {
                columnDefs: [],
                rowData: [],
                rowSelection: { mode: 'multiRow' },
            });
            await waitForMissingModuleReports();

            expect(consoleErrorSpy).toHaveBeenCalledWith(
                expect.stringContaining('error #200'),
                expect.stringContaining('RowSelectionModule'),
                expect.any(String)
            );
        });
    });

    describe('unsupported row model warnings', () => {
        test('warns when gridOption is not supported by current row model', () => {
            gridsManager.createGrid('myGrid', {
                columnDefs: [],
                rowData: [],
                serverSideInitialRowCount: 5,
            });

            expect(consoleWarnSpy).toHaveBeenCalledWith(
                expect.stringContaining('warning #309'),
                expect.stringContaining('`serverSideInitialRowCount` is not supported with the `clientSide` row model'),
                expect.any(String)
            );
        });

        test('warns only once for same unsupported row model property', async () => {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [],
                rowData: [],
                serverSideInitialRowCount: 5,
            });
            await new GridColumns(api, `warns only once for same unsupported row model property setup`).checkColumns(
                ``
            );
            await new GridRows(api, `warns only once for same unsupported row model property setup`).check(`
                ROOT id:ROOT_NODE_ID
            `);

            const rowModelWarnings = () =>
                consoleWarnSpy.mock.calls.filter((args) =>
                    args.join(' ').includes('`serverSideInitialRowCount` is not supported')
                );

            expect(rowModelWarnings()).toHaveLength(1);

            api.updateGridOptions({ serverSideInitialRowCount: 10 } as any);

            expect(rowModelWarnings()).toHaveLength(1);
            await new GridRows(api, `warns only once for same unsupported row model property final state`).check(`
                ROOT id:ROOT_NODE_ID
            `);
        });

        test('does not warn when unsupported row model property has null value', () => {
            // Vue wrapper passes rowData: null even for serverSide row model grids
            gridsManager.createGrid('myGrid', {
                columnDefs: [],
                rowData: null as any,
                serverSideInitialRowCount: null as any,
            });

            const rowModelWarnings = consoleWarnSpy.mock.calls.filter((args) =>
                args.join(' ').includes('not supported with')
            );
            expect(rowModelWarnings).toHaveLength(0);
        });

        test('warns when unsupported row model property is later set to a real value', async () => {
            // Initially null (no warning), then updated to a real value (should warn)
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [],
                rowData: null as any,
                serverSideInitialRowCount: null as any,
            });
            await new GridColumns(
                api,
                `warns when unsupported row model property is later set to a real value setup`
            ).checkColumns(``);
            await new GridRows(api, `warns when unsupported row model property is later set to a real value setup`)
                .check(`
                    ROOT id:ROOT_NODE_ID
                `);

            const rowModelWarnings = () =>
                consoleWarnSpy.mock.calls.filter((args) =>
                    args.join(' ').includes('`serverSideInitialRowCount` is not supported')
                );

            expect(rowModelWarnings()).toHaveLength(0);

            // Now set a real value — should produce a warning
            api.updateGridOptions({ serverSideInitialRowCount: 5 } as any);

            expect(rowModelWarnings()).toHaveLength(1);
            await new GridRows(
                api,
                `warns when unsupported row model property is later set to a real value final state`
            ).check(`
                ROOT id:ROOT_NODE_ID
            `);
        });

        test('skips value-level validation for unsupported row model properties', () => {
            // serverSideInitialRowCount has supportedRowModels: ['serverSide']
            // Setting it on clientSide should only produce the row model warning,
            // not any type/dependency validation warnings for the value itself.
            gridsManager.createGrid('myGrid', {
                columnDefs: [],
                rowData: [],
                serverSideInitialRowCount: 5,
            });

            const allWarnings = consoleWarnSpy.mock.calls.map((args) => args.join(' '));
            const serverSideWarnings = allWarnings.filter((w) => w.includes('serverSideInitialRowCount'));

            // Should only have the "not supported with row model" warning
            expect(serverSideWarnings).toHaveLength(1);
            expect(serverSideWarnings[0]).toContain('not supported with the `clientSide` row model');
        });
    });
});
