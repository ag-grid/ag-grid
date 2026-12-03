import { waitFor } from '@testing-library/dom';
import {
    ALL_SEVERITIES,
    GridColumns,
    GridRows,
    TestGridsManager,
    asyncSetTimeout,
    mockGridLayout,
} from 'ag-test-utils';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'vitest';

import {
    ClientSideRowModelModule,
    PaginationModule,
    PinnedRowModule,
    RowAutoHeightModule,
    enableDevValidations,
    getGridElement,
} from 'ag-grid-community';
import type { ColDef, GridApi, IRowNode, ManagedGridOptions, RowPinnedType } from 'ag-grid-community';

import { VERSION } from '../version';

describe('Pinned rows', () => {
    const gridsManager = new TestGridsManager({
        modules: [PinnedRowModule, ClientSideRowModelModule, PaginationModule, RowAutoHeightModule],
    });

    const columnDefs = [{ field: 'athlete' }, { field: 'sport' }, { field: 'age' }];
    const topData = [{ athlete: 'Top Athlete', sport: 'Top Sport', age: 11 }];
    const bottomData = [{ athlete: 'Bottom Athlete', sport: 'Bottom Sport', age: 22 }];

    function getPinnedRowLayout(api: GridApi, floating: NonNullable<RowPinnedType>) {
        const rows: IRowNode[] = [];
        api.forEachPinnedRow(floating, (node) => rows.push(node));
        return {
            tops: rows.map((n) => n.rowTop!),
            heights: rows.map((n) => n.rowHeight!),
        };
    }

    function assertPinnedRowData(data: any[], location: 'top' | 'bottom', rowIndices?: string[]) {
        const pinnedRows = document.querySelectorAll(`.ag-grid-pinned-${location}-rows-container .ag-row-pinned`);

        expect(pinnedRows.length).toBe(data.length);

        Array.from(pinnedRows)
            // Have to sort because DOM order of nodes is not necessarily the same as the logical
            // order (because rows are positioned absolutely)
            .sort((a, b) => {
                const rowIndexA = a.getAttribute('row-index')!.split('-')[1];
                const rowIndexB = b.getAttribute('row-index')!.split('-')[1];
                return Number(rowIndexA) - Number(rowIndexB);
            })
            .forEach((row, i) => {
                const rowData = data[i];
                if (rowIndices?.[i] != null) {
                    expect(row.getAttribute('row-index')).toEqual(rowIndices[i]);
                }
                row.querySelectorAll('.ag-cell').forEach((cell, colIndex) => {
                    expect(cell.textContent).toBe(rowData[columnDefs[colIndex].field].toString());
                });
            });
    }

    beforeEach(() => {
        gridsManager.reset();
    });

    afterEach(() => {
        gridsManager.reset();
    });

    describe('top', () => {
        test('are shown', async () => {
            const api = gridsManager.createGrid('myGrid', { columnDefs, pinnedTopRowData: topData });

            assertPinnedRowData(topData, 'top');
            await new GridRows(api, 'pinned top rows').check(`
                PINNED_TOP id:t-0 athlete:"Top Athlete" sport:"Top Sport" age:11
                ROOT id:ROOT_NODE_ID
            `);

            await new GridColumns(api, 'columns').checkColumns(`
                CENTER
                ├── athlete "Athlete" width:200
                ├── sport "Sport" width:200
                └── age "Age" width:200
            `);
        });

        test('are shown then updated', async () => {
            const api = gridsManager.createGrid('myGrid', { columnDefs, pinnedTopRowData: topData });

            assertPinnedRowData(topData, 'top');
            await new GridRows(api, 'initial').check(`
                PINNED_TOP id:t-0 athlete:"Top Athlete" sport:"Top Sport" age:11
                ROOT id:ROOT_NODE_ID
            `);

            const updatedTopData = [{ athlete: 'Updated Top Athlete', sport: 'Updated Top Sport', age: 33 }];
            api.setGridOption('pinnedTopRowData', updatedTopData);
            assertPinnedRowData(updatedTopData, 'top');
            await new GridRows(api, 'after update').check(`
                PINNED_TOP id:t-1 athlete:"Updated Top Athlete" sport:"Updated Top Sport" age:33
                ROOT id:ROOT_NODE_ID
            `);
        });

        test('are shown then updated with getRowId', async () => {
            const getRowId = vitest.fn((p) => p.data.athlete);

            const api = gridsManager.createGrid('myGrid', {
                columnDefs,
                pinnedTopRowData: topData,
                getRowId,
            });

            assertPinnedRowData(topData, 'top');
            expect(getRowId).toHaveBeenLastCalledWith(expect.objectContaining({ data: topData[0], rowPinned: 'top' }));
            await new GridRows(api, 'initial').check(`
                PINNED_TOP id:"Top Athlete" athlete:"Top Athlete" sport:"Top Sport" age:11
                ROOT id:ROOT_NODE_ID
            `);

            const updatedTopData = [{ athlete: 'Updated Top Athlete', sport: 'Updated Top Sport', age: 33 }];
            api.setGridOption('pinnedTopRowData', updatedTopData);
            assertPinnedRowData(updatedTopData, 'top');

            expect(getRowId).toHaveBeenLastCalledWith(
                expect.objectContaining({ data: updatedTopData[0], rowPinned: 'top' })
            );
            await new GridRows(api, 'after update').check(`
                PINNED_TOP id:"Updated Top Athlete" athlete:"Updated Top Athlete" sport:"Updated Top Sport" age:33
                ROOT id:ROOT_NODE_ID
            `);
        });

        test('row data with matching ID is correctly updated', async () => {
            const getRowId = vitest.fn((p) => p.data.id);
            const pinnedTopRowData = [{ id: '3', athlete: 'Jake', sport: 'Top sport', age: 11 }];

            const api = gridsManager.createGrid('myGrid', {
                columnDefs,
                pinnedTopRowData,
                getRowId,
            });

            assertPinnedRowData(pinnedTopRowData, 'top');
            expect(getRowId).toHaveBeenLastCalledWith(
                expect.objectContaining({ data: pinnedTopRowData[0], rowPinned: 'top' })
            );
            await new GridRows(api, 'initial').check(`
                PINNED_TOP id:3 athlete:"Jake" sport:"Top sport" age:11
                ROOT id:ROOT_NODE_ID
            `);

            const updatedTop = [
                { id: '3', athlete: 'Peter', sport: 'Updated top sport', age: 12 },
                { id: '4', athlete: 'Victor', sport: 'new sport', age: 22 },
            ];

            api.setGridOption('pinnedTopRowData', updatedTop);

            assertPinnedRowData(updatedTop, 'top');
            expect(getRowId).toHaveBeenLastCalledWith(
                expect.objectContaining({ data: updatedTop[1], rowPinned: 'top' })
            );
            await new GridRows(api, 'after update').check(`
                PINNED_TOP id:3 athlete:"Peter" sport:"Updated top sport" age:12
                PINNED_TOP id:4 athlete:"Victor" sport:"new sport" age:22
                ROOT id:ROOT_NODE_ID
            `);
        });

        test('row data with matching ID is correctly updated with a new row order', async () => {
            const getRowId = vitest.fn((p) => p.data.id);
            const pinnedTopRowData = [{ id: '3', athlete: 'Jake', sport: 'Top sport', age: 11 }];

            const api = gridsManager.createGrid('myGrid', {
                columnDefs,
                pinnedTopRowData,
                getRowId,
            });

            assertPinnedRowData(pinnedTopRowData, 'top');
            expect(getRowId).toHaveBeenLastCalledWith(
                expect.objectContaining({ data: pinnedTopRowData[0], rowPinned: 'top' })
            );
            await new GridRows(api, 'initial').check(`
                PINNED_TOP id:3 athlete:"Jake" sport:"Top sport" age:11
                ROOT id:ROOT_NODE_ID
            `);

            const updatedTop = [
                { id: '4', athlete: 'Victor', sport: 'new sport', age: 22 },
                { id: '3', athlete: 'Peter', sport: 'Updated top sport', age: 12 },
            ];

            api.setGridOption('pinnedTopRowData', updatedTop);

            assertPinnedRowData(updatedTop, 'top');
            expect(getRowId).toHaveBeenLastCalledWith(
                expect.objectContaining({ data: updatedTop[1], rowPinned: 'top' })
            );
            await new GridRows(api, 'after reorder').check(`
                PINNED_TOP id:4 athlete:"Victor" sport:"new sport" age:22
                PINNED_TOP id:3 athlete:"Peter" sport:"Updated top sport" age:12
                ROOT id:ROOT_NODE_ID
            `);
        });

        test('remove and re-order rows', async () => {
            const getRowId = vitest.fn((p) => p.data.id);
            const pinnedTopRowData = [
                { id: '3', athlete: 'Jake', sport: 'Top sport 0', age: 11 },
                { id: '4', athlete: 'Peter', sport: 'Top sport 1', age: 12 },
                { id: '5', athlete: 'Victor', sport: 'Top sport 2', age: 22 },
            ];

            const api = gridsManager.createGrid('myGrid', {
                columnDefs,
                pinnedTopRowData,
                getRowId,
            });

            assertPinnedRowData(pinnedTopRowData, 'top', ['t-0', 't-1', 't-2']);
            expect(getRowId).toHaveBeenLastCalledWith(
                expect.objectContaining({ data: pinnedTopRowData[2], rowPinned: 'top' })
            );
            await new GridRows(api, 'initial').check(`
                PINNED_TOP id:3 athlete:"Jake" sport:"Top sport 0" age:11
                PINNED_TOP id:4 athlete:"Peter" sport:"Top sport 1" age:12
                PINNED_TOP id:5 athlete:"Victor" sport:"Top sport 2" age:22
                ROOT id:ROOT_NODE_ID
            `);

            const updatedTop = [
                { id: '5', athlete: 'Charles', sport: 'new sport 0', age: 22 },
                { id: '3', athlete: 'Jake', sport: 'new sport 1', age: 14 },
            ];

            api.setGridOption('pinnedTopRowData', updatedTop);

            assertPinnedRowData(updatedTop, 'top', ['t-0', 't-1']);
            expect(getRowId).toHaveBeenLastCalledWith(
                expect.objectContaining({ data: updatedTop[1], rowPinned: 'top' })
            );
            await new GridRows(api, 'after remove and reorder').check(`
                PINNED_TOP id:5 athlete:"Charles" sport:"new sport 0" age:22
                PINNED_TOP id:3 athlete:"Jake" sport:"new sport 1" age:14
                ROOT id:ROOT_NODE_ID
            `);
        });

        test('rows removed by an update or by clearing the row data report virtualRowRemoved once each and have no row index', async () => {
            const removedRowIds: (string | undefined)[] = [];
            const api = gridsManager.createGrid('myGrid', {
                columnDefs,
                pinnedTopRowData: [
                    { id: '3', athlete: 'Jake', sport: 'Top sport 0', age: 11 },
                    { id: '4', athlete: 'Peter', sport: 'Top sport 1', age: 12 },
                    { id: '5', athlete: 'Victor', sport: 'Top sport 2', age: 22 },
                ],
                getRowId: (p) => p.data.id,
                onVirtualRowRemoved: (event) => removedRowIds.push(event.node.id),
            });
            const removedRow = api.getPinnedTopRow(1)!;

            api.setGridOption('pinnedTopRowData', [
                { id: '5', athlete: 'Charles', sport: 'new sport 0', age: 22 },
                { id: '3', athlete: 'Jake', sport: 'new sport 1', age: 14 },
            ]);
            await waitFor(() => expect(removedRowIds).toEqual(['4']));
            expect({ id: removedRow.id, rowIndex: removedRow.rowIndex, rowTop: removedRow.rowTop }).toEqual({
                id: '4',
                rowIndex: null,
                rowTop: null,
            });

            const clearedRow = api.getPinnedTopRow(0)!;
            api.setGridOption('pinnedTopRowData', undefined);
            await waitFor(() => expect(removedRowIds.sort()).toEqual(['3', '4', '5']));
            expect({ id: clearedRow.id, rowIndex: clearedRow.rowIndex, rowTop: clearedRow.rowTop }).toEqual({
                id: '5',
                rowIndex: null,
                rowTop: null,
            });
        });

        test('rows whose id is an object property name are shown and updated, top and bottom, also after a clear', async () => {
            const row = (sport: string) => ({ id: 'constructor', athlete: 'Jake', sport, age: 11 });
            const api = gridsManager.createGrid('myGrid', {
                columnDefs,
                pinnedTopRowData: [row('top 0')],
                pinnedBottomRowData: [row('bottom 0')],
                getRowId: (p) => p.data.id,
            });

            api.setGridOption('pinnedTopRowData', [row('top 1')]);
            api.setGridOption('pinnedBottomRowData', [row('bottom 1')]);
            assertPinnedRowData([row('top 1')], 'top');
            assertPinnedRowData([row('bottom 1')], 'bottom');

            api.setGridOption('pinnedTopRowData', undefined);
            api.setGridOption('pinnedTopRowData', [row('top 2')]);
            api.setGridOption('pinnedTopRowData', [row('top 3')]);
            assertPinnedRowData([row('top 3')], 'top');
        });

        test('rows are cleared on setting undefined rowData', async () => {
            const api = gridsManager.createGrid('myGrid', { columnDefs, pinnedTopRowData: topData });

            assertPinnedRowData(topData, 'top');
            await new GridRows(api, 'initial').check(`
                PINNED_TOP id:t-0 athlete:"Top Athlete" sport:"Top Sport" age:11
                ROOT id:ROOT_NODE_ID
            `);

            api.setGridOption('pinnedTopRowData', undefined);
            assertPinnedRowData([], 'top');
            await new GridRows(api, 'after clear').check(`
                ROOT id:ROOT_NODE_ID
            `);
        });

        test('cannot render duplicate rows with getRowId', () => {
            // Duplicate pinned-row ids are the condition under test; assert the duplicate-id warning.
            enableDevValidations({ throwOn: ALL_SEVERITIES, suppress: [96] });

            const consoleWarnSpy = vitest.spyOn(console, 'warn').mockImplementation(() => {});
            const getRowId = vitest.fn((p) => JSON.stringify(p.data));
            gridsManager.createGrid('myGrid', { columnDefs, pinnedTopRowData: topData.concat(topData), getRowId });

            assertPinnedRowData(topData, 'top', ['t-0']);
            expect(consoleWarnSpy).toHaveBeenCalledTimes(1);
            expect(consoleWarnSpy).toHaveBeenLastCalledWith(
                'AG Grid: warning #96',
                'Duplicate ID',
                JSON.stringify(topData[0]),
                'found for pinned row with data',
                topData[0],
                'When `getRowId` is defined, it must return unique IDs for all pinned rows. Use the `rowPinned` parameter.',
                expect.stringContaining(
                    `/javascript-data-grid/errors/96?_version_=${VERSION}&id=%7B%22athlete%22%3A%22Top+Athlete%22%2C%22sport%22%3A%22Top+Sport%22%2C%22age%22%3A11%7D&data=%7B%22athlete%22%3A%22Top+Athlete%22%2C%22sport%22%3A%22Top+Sport%22%2C%22age%22%3A11%7D`
                )
            );
            consoleWarnSpy.mockRestore();
        });

        // AG-16844: when column autoHeight grows pinned rows after initial render, rowTop must be
        // re-stacked so rows don't overlap. Only the final row used to expand correctly.
        test('rowTop re-stacks when pinned row heights grow after render', async () => {
            const pinned = [
                { athlete: 'A', sport: 'SA', age: 1 },
                { athlete: 'B', sport: 'SB', age: 2 },
                { athlete: 'C', sport: 'SC', age: 3 },
            ];
            const api = gridsManager.createGrid('myGrid', {
                columnDefs,
                rowData: [{ athlete: 'body', sport: 'body', age: 0 }],
                pinnedTopRowData: pinned,
            });
            await new GridColumns(api, `rowTop re-stacks when pinned row heights grow after render setup`).checkColumns(
                `
                    CENTER
                    ├── athlete "Athlete" width:200
                    ├── sport "Sport" width:200
                    └── age "Age" width:200
                `
            );
            await new GridRows(api, `rowTop re-stacks when pinned row heights grow after render setup`).check(`
                PINNED_TOP id:t-0 athlete:"A" sport:"SA" age:1
                PINNED_TOP id:t-1 athlete:"B" sport:"SB" age:2
                PINNED_TOP id:t-2 athlete:"C" sport:"SC" age:3
                ROOT id:ROOT_NODE_ID
                └── LEAF id:0 athlete:"body" sport:"body" age:0
            `);

            const initial = getPinnedRowLayout(api, 'top');
            expect(initial.tops).toEqual([0, initial.heights[0], initial.heights[0] + initial.heights[1]]);

            const newHeights = [80, 60, initial.heights[2]];
            let i = 0;
            api.forEachPinnedRow('top', (node) => node.setRowHeight(newHeights[i++]));
            api.onRowHeightChanged();

            const after = getPinnedRowLayout(api, 'top');
            expect(after.heights).toEqual(newHeights);
            expect(after.tops).toEqual([0, newHeights[0], newHeights[0] + newHeights[1]]);
            await new GridRows(api, `rowTop re-stacks when pinned row heights grow after render final state`).check(`
                PINNED_TOP id:t-0 athlete:"A" sport:"SA" age:1
                PINNED_TOP id:t-1 athlete:"B" sport:"SB" age:2
                PINNED_TOP id:t-2 athlete:"C" sport:"SC" age:3
                ROOT id:ROOT_NODE_ID
                └── LEAF id:0 athlete:"body" sport:"body" age:0
            `);
        });

        // A pinned row is measured by the same auto-height pass as a body row, which reaches it among the
        // rendered rows rather than through the pinned models.
        test('a pinned row with an auto-height column is measured', async () => {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [{ field: 'athlete' }, { field: 'sport', autoHeight: true }],
                rowData: [{ athlete: 'body', sport: 'body', age: 0 }],
                pinnedTopRowData: [{ athlete: 'A', sport: 'SA', age: 1 }],
            });
            const gridEl = getGridElement(api)!;
            const pinnedCell = gridEl.querySelector('.ag-grid-pinned-top-rows-container [col-id="sport"]')!;
            expect(pinnedCell).not.toBeNull();
            // happy-dom lays nothing out, so the height a measurement would find has to be supplied.
            Object.defineProperty(pinnedCell.firstElementChild, 'offsetHeight', { value: 90, configurable: true });

            await waitFor(() => expect(getPinnedRowLayout(api, 'top').heights[0]).toBeGreaterThanOrEqual(90));
        });

        // The only pinned row keeps its top at zero however tall it grows, so nothing but the section
        // total reports the change to the container that reserves its space.
        test('the container follows the only pinned row growing', async () => {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs,
                rowData: [{ athlete: 'body', sport: 'body', age: 0 }],
                pinnedTopRowData: topData,
            });
            await new GridRows(api, 'the container follows the only pinned row growing').check(`
                PINNED_TOP id:t-0 athlete:"Top Athlete" sport:"Top Sport" age:11
                ROOT id:ROOT_NODE_ID
                └── LEAF id:0 athlete:"body" sport:"body" age:0
            `);

            const container = document.querySelector<HTMLElement>('.ag-grid-pinned-top-rows-container')!;
            const containerHeight = Number.parseFloat(container.style.height);
            const rowHeight = getPinnedRowLayout(api, 'top').heights[0];

            api.forEachPinnedRow('top', (node) => node.setRowHeight(rowHeight + 40));
            api.onRowHeightChanged();

            expect(getPinnedRowLayout(api, 'top').tops).toEqual([0]);
            expect(Number.parseFloat(container.style.height)).toBe(containerHeight + 40);
        });

        test('a walk of the pinned rows skips the rows its callback removes, by an update or by clearing them', () => {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs,
                pinnedTopRowData: [{ id: 'a' }, { id: 'b' }, { id: 'c' }],
                getRowId: (params) => params.data.id,
            });
            const updateWalk: (string | undefined)[] = [];
            const clearWalk: (string | undefined)[] = [];

            api.forEachPinnedRow('top', (node) => {
                updateWalk.push(node?.id);
                if (node.id === 'a') {
                    api.setGridOption('pinnedTopRowData', [{ id: 'a' }, { id: 'c' }]);
                }
            });
            api.forEachPinnedRow('top', (node) => {
                clearWalk.push(node?.id);
                api.setGridOption('pinnedTopRowData', undefined);
            });

            expect({ updateWalk, clearWalk }).toEqual({ updateWalk: ['a', 'c'], clearWalk: ['a'] });
        });

        test('a rowHeight change reaches the top and bottom pinned rows of a grid with no body rows', async () => {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs,
                rowData: [],
                pinnedTopRowData: [...topData, ...topData],
                pinnedBottomRowData: [...bottomData, ...bottomData],
            });
            await waitFor(() => expect(getPinnedRowLayout(api, 'top').heights).toEqual([42, 42]));
            expect(getPinnedRowLayout(api, 'bottom').heights).toEqual([42, 42]);

            api.setGridOption('rowHeight', 80);

            expect(getPinnedRowLayout(api, 'top')).toEqual({ tops: [0, 80], heights: [80, 80] });
            expect(getPinnedRowLayout(api, 'bottom')).toEqual({ tops: [0, 80], heights: [80, 80] });
        });

        test('resetRowHeights leaves the top and bottom rows of pinned row data at their heights', async () => {
            let height = 30;
            const api = gridsManager.createGrid('myGrid', {
                columnDefs,
                rowData: [{ athlete: 'Body Athlete', sport: 'Body Sport', age: 33 }],
                pinnedTopRowData: [...topData, ...topData],
                pinnedBottomRowData: [...bottomData, ...bottomData],
                getRowHeight: () => height,
            });
            await waitFor(() => expect(getPinnedRowLayout(api, 'top').heights).toEqual([30, 30]));

            height = 50;
            api.resetRowHeights();

            // control: the body row takes its new height
            await waitFor(() => expect(api.getDisplayedRowAtIndex(0)!.rowHeight).toBe(50));
            expect(getPinnedRowLayout(api, 'top')).toEqual({ tops: [0, 30], heights: [30, 30] });
            expect(getPinnedRowLayout(api, 'bottom')).toEqual({ tops: [0, 30], heights: [30, 30] });
        });

        test('pinned rows cleared from a grid with no body rows free their sections, top then bottom', async () => {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs,
                rowData: [],
                pinnedTopRowData: topData,
                pinnedBottomRowData: bottomData,
            });
            const sections = () => {
                const gridElement = getGridElement(api)!;
                const viewportStyle = gridElement.querySelector<HTMLElement>('.ag-grid-viewport')!.style;
                const scrollableArea = gridElement.querySelector<HTMLElement>('.ag-grid-scrollable-area')!.classList;
                return {
                    top: scrollableArea.contains('ag-has-top-pinned-rows'),
                    topHeight: viewportStyle.getPropertyValue('--ag-internal-top-rows-height'),
                    bottom: scrollableArea.contains('ag-has-bottom-pinned-rows'),
                    bottomHeight: viewportStyle.getPropertyValue('--ag-internal-bottom-rows-height'),
                };
            };
            await waitFor(() =>
                expect(sections()).toEqual({ top: true, topHeight: '43px', bottom: true, bottomHeight: '43px' })
            );

            api.setGridOption('pinnedTopRowData', []);
            await waitFor(() =>
                expect(sections()).toEqual({ top: false, topHeight: '0px', bottom: true, bottomHeight: '43px' })
            );

            api.setGridOption('pinnedBottomRowData', []);
            await waitFor(() =>
                expect(sections()).toEqual({ top: false, topHeight: '0px', bottom: false, bottomHeight: '0px' })
            );
        });
    });

    describe('bottom', () => {
        test('are shown', async () => {
            const api = gridsManager.createGrid('myGrid', { columnDefs, pinnedBottomRowData: bottomData });

            assertPinnedRowData(bottomData, 'bottom');
            await new GridRows(api, 'pinned bottom rows').check(`
                ROOT id:ROOT_NODE_ID
                PINNED_BOTTOM id:b-0 athlete:"Bottom Athlete" sport:"Bottom Sport" age:22
            `);
        });

        test('bottom pinned row keeps sticky left and right lanes in horizontal layouts', async () => {
            const wideColumnDefs: ColDef[] = [
                { field: 'left', pinned: 'left', width: 180 },
                { field: 'c1', width: 220 },
                { field: 'c2', width: 220 },
                { field: 'c3', width: 220 },
                { field: 'right', pinned: 'right', width: 180 },
            ];
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: wideColumnDefs,
                rowData: [{ left: 'L1', c1: 'C1', c2: 'C2', c3: 'C3', right: 'R1' }],
                pinnedBottomRowData: [{ left: 'LB', c1: 'CB1', c2: 'CB2', c3: 'CB3', right: 'RB' }],
            });
            await new GridColumns(
                api,
                `bottom pinned row keeps sticky left and right lanes in horizontal layouts setup`
            ).checkColumns(`
                LEFT
                └── left "Left" width:180
                CENTER
                ├── c1 "C1" width:220
                ├── c2 "C2" width:220
                └── c3 "C3" width:220
                RIGHT
                └── right "Right" width:180
            `);
            await new GridRows(api, `bottom pinned row keeps sticky left and right lanes in horizontal layouts setup`)
                .check(`
                    ROOT id:ROOT_NODE_ID
                    └── LEAF id:0 left:"L1" c1:"C1" c2:"C2" c3:"C3" right:"R1"
                    PINNED_BOTTOM id:b-0 left:"LB" c1:"CB1" c2:"CB2" c3:"CB3" right:"RB"
                `);

            const root = TestGridsManager.getHTMLElement(api)!;
            const bottomContainer = root.querySelector<HTMLElement>('.ag-grid-pinned-bottom-rows-container')!;
            const bottomRow = root.querySelector<HTMLElement>('.ag-grid-pinned-bottom-rows-container .ag-row')!;
            const leftLane = bottomRow.querySelector<HTMLElement>('.ag-grid-pinned-left-cells')!;
            const rightLane = bottomRow.querySelector<HTMLElement>('.ag-grid-pinned-right-cells')!;

            expect(bottomContainer).toBeTruthy();
            expect(leftLane).toBeTruthy();
            expect(rightLane).toBeTruthy();
            assertBottomPinnedContainerAllowsStickyLanes();
            await new GridRows(
                api,
                `bottom pinned row keeps sticky left and right lanes in horizontal layouts final state`
            ).check(`
                ROOT id:ROOT_NODE_ID
                └── LEAF id:0 left:"L1" c1:"C1" c2:"C2" c3:"C3" right:"R1"
                PINNED_BOTTOM id:b-0 left:"LB" c1:"CB1" c2:"CB2" c3:"CB3" right:"RB"
            `);
        });

        test('are shown then updated', async () => {
            const api = gridsManager.createGrid('myGrid', { columnDefs, pinnedBottomRowData: bottomData });

            assertPinnedRowData(bottomData, 'bottom');
            await new GridRows(api, 'initial').check(`
                ROOT id:ROOT_NODE_ID
                PINNED_BOTTOM id:b-0 athlete:"Bottom Athlete" sport:"Bottom Sport" age:22
            `);

            const updatedBottom = [{ athlete: 'Updated Bottom Athlete', sport: 'Updated Bottom Sport', age: 33 }];
            api.setGridOption('pinnedBottomRowData', updatedBottom);
            assertPinnedRowData(updatedBottom, 'bottom');
            await new GridRows(api, 'after update').check(`
                ROOT id:ROOT_NODE_ID
                PINNED_BOTTOM id:b-1 athlete:"Updated Bottom Athlete" sport:"Updated Bottom Sport" age:33
            `);
        });

        test('are shown then updated with getRowId', async () => {
            const getRowId = vitest.fn((p) => p.data.athlete);

            const api = gridsManager.createGrid('myGrid', {
                columnDefs,
                pinnedBottomRowData: bottomData,
                getRowId,
            });

            expect(getRowId).toHaveBeenLastCalledWith(
                expect.objectContaining({ data: bottomData[0], rowPinned: 'bottom' })
            );

            assertPinnedRowData(bottomData, 'bottom');
            await new GridRows(api, 'initial').check(`
                ROOT id:ROOT_NODE_ID
                PINNED_BOTTOM id:"Bottom Athlete" athlete:"Bottom Athlete" sport:"Bottom Sport" age:22
            `);

            const updatedBottom = [{ athlete: 'Updated Bottom Athlete', sport: 'Updated Bottom Sport', age: 33 }];
            api.setGridOption('pinnedBottomRowData', updatedBottom);
            assertPinnedRowData(updatedBottom, 'bottom');

            expect(getRowId).toHaveBeenLastCalledWith(
                expect.objectContaining({ data: updatedBottom[0], rowPinned: 'bottom' })
            );
            await new GridRows(api, 'after update').check(`
                ROOT id:ROOT_NODE_ID
                PINNED_BOTTOM id:"Updated Bottom Athlete" athlete:"Updated Bottom Athlete" sport:"Updated Bottom Sport" age:33
            `);
        });

        test('row data with matching ID is correctly updated', async () => {
            const getRowId = vitest.fn((p) => p.data.id);
            const pinnedBottomRowData = [{ id: '3', athlete: 'Jake', sport: 'Top sport', age: 11 }];

            const api = gridsManager.createGrid('myGrid', {
                columnDefs,
                pinnedBottomRowData,
                getRowId,
            });

            assertPinnedRowData(pinnedBottomRowData, 'bottom');
            expect(getRowId).toHaveBeenLastCalledWith(
                expect.objectContaining({ data: pinnedBottomRowData[0], rowPinned: 'bottom' })
            );
            await new GridRows(api, 'initial').check(`
                ROOT id:ROOT_NODE_ID
                PINNED_BOTTOM id:3 athlete:"Jake" sport:"Top sport" age:11
            `);

            const updatedBottom = [
                { id: '3', athlete: 'Peter', sport: 'Updated bottom sport', age: 12 },
                { id: '4', athlete: 'Victor', sport: 'new sport', age: 22 },
            ];

            api.setGridOption('pinnedBottomRowData', updatedBottom);

            assertPinnedRowData(updatedBottom, 'bottom');
            expect(getRowId).toHaveBeenLastCalledWith(
                expect.objectContaining({ data: updatedBottom[1], rowPinned: 'bottom' })
            );
            await new GridRows(api, 'after update').check(`
                ROOT id:ROOT_NODE_ID
                PINNED_BOTTOM id:3 athlete:"Peter" sport:"Updated bottom sport" age:12
                PINNED_BOTTOM id:4 athlete:"Victor" sport:"new sport" age:22
            `);
        });

        test('row data with matching ID is correctly updated with a new row order', async () => {
            const getRowId = vitest.fn((p) => p.data.id);
            const pinnedBottomRowData = [{ id: '3', athlete: 'Jake', sport: 'Top sport', age: 11 }];

            const api = gridsManager.createGrid('myGrid', {
                columnDefs,
                pinnedBottomRowData,
                getRowId,
            });

            assertPinnedRowData(pinnedBottomRowData, 'bottom');
            expect(getRowId).toHaveBeenLastCalledWith(
                expect.objectContaining({ data: pinnedBottomRowData[0], rowPinned: 'bottom' })
            );
            await new GridRows(api, 'initial').check(`
                ROOT id:ROOT_NODE_ID
                PINNED_BOTTOM id:3 athlete:"Jake" sport:"Top sport" age:11
            `);

            const updatedBottom = [
                { id: '4', athlete: 'Victor', sport: 'new sport', age: 22 },
                { id: '3', athlete: 'Peter', sport: 'Updated bottom sport', age: 12 },
            ];

            api.setGridOption('pinnedBottomRowData', updatedBottom);

            assertPinnedRowData(updatedBottom, 'bottom');
            expect(getRowId).toHaveBeenLastCalledWith(
                expect.objectContaining({ data: updatedBottom[1], rowPinned: 'bottom' })
            );
            await new GridRows(api, 'after reorder').check(`
                ROOT id:ROOT_NODE_ID
                PINNED_BOTTOM id:4 athlete:"Victor" sport:"new sport" age:22
                PINNED_BOTTOM id:3 athlete:"Peter" sport:"Updated bottom sport" age:12
            `);
        });

        test('remove and re-order rows', async () => {
            const getRowId = vitest.fn((p) => p.data.id);
            const pinnedBottomRowData = [
                { id: '3', athlete: 'Jake', sport: 'Bottom sport 0', age: 11 },
                { id: '4', athlete: 'Peter', sport: 'Bottom sport 1', age: 12 },
                { id: '5', athlete: 'Victor', sport: 'Bottom sport 2', age: 22 },
            ];

            const api = gridsManager.createGrid('myGrid', {
                columnDefs,
                pinnedBottomRowData,
                getRowId,
            });

            assertPinnedRowData(pinnedBottomRowData, 'bottom', ['b-0', 'b-1', 'b-2']);
            expect(getRowId).toHaveBeenLastCalledWith(
                expect.objectContaining({ data: pinnedBottomRowData[2], rowPinned: 'bottom' })
            );
            await new GridRows(api, 'initial').check(`
                ROOT id:ROOT_NODE_ID
                PINNED_BOTTOM id:3 athlete:"Jake" sport:"Bottom sport 0" age:11
                PINNED_BOTTOM id:4 athlete:"Peter" sport:"Bottom sport 1" age:12
                PINNED_BOTTOM id:5 athlete:"Victor" sport:"Bottom sport 2" age:22
            `);

            const updatedBottom = [
                { id: '5', athlete: 'Charles', sport: 'new sport 0', age: 22 },
                { id: '3', athlete: 'Jake', sport: 'new sport 1', age: 14 },
            ];

            api.setGridOption('pinnedBottomRowData', updatedBottom);

            assertPinnedRowData(updatedBottom, 'bottom', ['b-0', 'b-1']);
            expect(getRowId).toHaveBeenLastCalledWith(
                expect.objectContaining({ data: updatedBottom[1], rowPinned: 'bottom' })
            );
            await new GridRows(api, 'after remove and reorder').check(`
                ROOT id:ROOT_NODE_ID
                PINNED_BOTTOM id:5 athlete:"Charles" sport:"new sport 0" age:22
                PINNED_BOTTOM id:3 athlete:"Jake" sport:"new sport 1" age:14
            `);
        });

        test('rows are cleared on setting undefined rowData', async () => {
            const api = gridsManager.createGrid('myGrid', { columnDefs, pinnedBottomRowData: bottomData });

            assertPinnedRowData(bottomData, 'bottom');
            await new GridRows(api, 'initial').check(`
                ROOT id:ROOT_NODE_ID
                PINNED_BOTTOM id:b-0 athlete:"Bottom Athlete" sport:"Bottom Sport" age:22
            `);

            api.setGridOption('pinnedBottomRowData', undefined);
            assertPinnedRowData([], 'bottom');
            await new GridRows(api, 'after clear').check(`
                ROOT id:ROOT_NODE_ID
            `);
        });

        test('cannot render duplicate rows with getRowId', () => {
            // Duplicate pinned-row ids are the condition under test; assert the duplicate-id warning.
            enableDevValidations({ throwOn: ALL_SEVERITIES, suppress: [96] });

            const consoleWarnSpy = vitest.spyOn(console, 'warn').mockImplementation(() => {});
            const getRowId = vitest.fn((p) => JSON.stringify(p.data));
            gridsManager.createGrid('myGrid', {
                columnDefs,
                pinnedBottomRowData: bottomData.concat(bottomData),
                getRowId,
            });

            assertPinnedRowData(bottomData, 'bottom', ['b-0']);
            expect(consoleWarnSpy).toHaveBeenCalledTimes(1);
            expect(consoleWarnSpy).toHaveBeenLastCalledWith(
                'AG Grid: warning #96',
                'Duplicate ID',
                JSON.stringify(bottomData[0]),
                'found for pinned row with data',
                bottomData[0],
                'When `getRowId` is defined, it must return unique IDs for all pinned rows. Use the `rowPinned` parameter.',
                expect.stringContaining(
                    `/javascript-data-grid/errors/96?_version_=${VERSION}&id=%7B%22athlete%22%3A%22Bottom+Athlete%22%2C%22sport%22%3A%22Bottom+Sport%22%2C%22age%22%3A22%7D&data=%7B%22athlete%22%3A%22Bottom+Athlete%22%2C%22sport%22%3A%22Bottom+Sport%22%2C%22age%22%3A22%7D`
                )
            );
            consoleWarnSpy.mockRestore();
        });

        // AG-16844: bottom-pinned rows must also re-stack rowTop after autoHeight growth.
        test('rowTop re-stacks when pinned row heights grow after render', async () => {
            const pinned = [
                { athlete: 'A', sport: 'SA', age: 1 },
                { athlete: 'B', sport: 'SB', age: 2 },
                { athlete: 'C', sport: 'SC', age: 3 },
            ];
            const api = gridsManager.createGrid('myGrid', {
                columnDefs,
                rowData: [{ athlete: 'body', sport: 'body', age: 0 }],
                pinnedBottomRowData: pinned,
            });
            await new GridColumns(api, `rowTop re-stacks when pinned row heights grow after render setup`).checkColumns(
                `
                    CENTER
                    ├── athlete "Athlete" width:200
                    ├── sport "Sport" width:200
                    └── age "Age" width:200
                `
            );
            await new GridRows(api, `rowTop re-stacks when pinned row heights grow after render setup`).check(`
                ROOT id:ROOT_NODE_ID
                └── LEAF id:0 athlete:"body" sport:"body" age:0
                PINNED_BOTTOM id:b-0 athlete:"A" sport:"SA" age:1
                PINNED_BOTTOM id:b-1 athlete:"B" sport:"SB" age:2
                PINNED_BOTTOM id:b-2 athlete:"C" sport:"SC" age:3
            `);

            const initial = getPinnedRowLayout(api, 'bottom');
            expect(initial.tops).toEqual([0, initial.heights[0], initial.heights[0] + initial.heights[1]]);

            const newHeights = [80, 60, initial.heights[2]];
            let i = 0;
            api.forEachPinnedRow('bottom', (node) => node.setRowHeight(newHeights[i++]));
            api.onRowHeightChanged();

            const after = getPinnedRowLayout(api, 'bottom');
            expect(after.heights).toEqual(newHeights);
            expect(after.tops).toEqual([0, newHeights[0], newHeights[0] + newHeights[1]]);
            await new GridRows(api, `rowTop re-stacks when pinned row heights grow after render final state`).check(`
                ROOT id:ROOT_NODE_ID
                └── LEAF id:0 athlete:"body" sport:"body" age:0
                PINNED_BOTTOM id:b-0 athlete:"A" sport:"SA" age:1
                PINNED_BOTTOM id:b-1 athlete:"B" sport:"SB" age:2
                PINNED_BOTTOM id:b-2 athlete:"C" sport:"SC" age:3
            `);
        });
    });

    // Each pinned row takes one body row's height out of the body viewport.
    test('the auto page size follows pinned rows added and removed, top and bottom', async () => {
        const api = await gridsManager.createGridAndWait('myGrid', {
            columnDefs,
            rowData: Array.from({ length: 100 }, (_, i) => ({ athlete: `Athlete ${i}`, sport: 'Sport', age: i })),
            pagination: true,
            paginationAutoPageSize: true,
        });
        const pageSize = api.paginationGetPageSize();
        expect(pageSize).toBeGreaterThan(3);
        const threeRows = [topData[0], topData[0], topData[0]];

        api.setGridOption('pinnedTopRowData', threeRows);
        await waitFor(() => expect(api.paginationGetPageSize()).toBe(pageSize - 3));
        api.setGridOption('pinnedTopRowData', []);
        await waitFor(() => expect(api.paginationGetPageSize()).toBe(pageSize));

        api.setGridOption('pinnedBottomRowData', threeRows);
        await waitFor(() => expect(api.paginationGetPageSize()).toBe(pageSize - 3));
        api.setGridOption('pinnedBottomRowData', []);
        await waitFor(() => expect(api.paginationGetPageSize()).toBe(pageSize));
    });

    test.skip('pinned row data set in one call is told before modelUpdated, with columnDefs or rowData, whatever the key order', async () => {
        const api = gridsManager.createGrid('pinnedRowDataOrder', { columnDefs, rowData: [] });
        const events: string[] = [];
        for (const type of ['modelUpdated', 'pinnedRowDataChanged'] as const) {
            api.addEventListener(type, () => events.push(type));
        }
        const told = async (options: ManagedGridOptions) => {
            events.length = 0;
            api.updateGridOptions(options);
            await asyncSetTimeout(0);
            return events.slice();
        };

        const withColumns = [
            await told({ columnDefs: [...columnDefs, { field: 'country' }], pinnedTopRowData: topData }),
            await told({ pinnedTopRowData: bottomData, columnDefs }),
        ];
        const withRows = [
            await told({ pinnedTopRowData: topData, rowData: [{ athlete: 'A', sport: 'S', age: 1 }] }),
            await told({ rowData: [{ athlete: 'B', sport: 'S', age: 2 }], pinnedTopRowData: bottomData }),
        ];

        expect({ withColumns, withRows }).toEqual({
            withColumns: [
                ['pinnedRowDataChanged', 'modelUpdated'],
                ['pinnedRowDataChanged', 'modelUpdated'],
            ],
            withRows: [
                ['pinnedRowDataChanged', 'modelUpdated'],
                ['pinnedRowDataChanged', 'modelUpdated'],
            ],
        });
    });

    test.skip('top and bottom pinned row data set in one call are told once, with both sections in place', async () => {
        const api = gridsManager.createGrid('pinnedRowDataOnce', { columnDefs, rowData: [] });
        const told: string[] = [];
        api.addEventListener('pinnedRowDataChanged', () =>
            told.push(`top:${api.getPinnedTopRowCount()} bottom:${api.getPinnedBottomRowCount()}`)
        );

        api.updateGridOptions({ pinnedTopRowData: topData, pinnedBottomRowData: bottomData });
        await asyncSetTimeout(0);

        expect(told).toEqual([`top:${topData.length} bottom:${bottomData.length}`]);
    });

    // A pinned row's `row-index` is prefixed (`t-0`/`b-0`), so a mocked layout that parses it whole hands
    // back NaN and every coordinate a test derives from the row — hover, click, hit-test — is NaN too.
    test('a pinned row measures to a usable rect in the mocked layout', () => {
        const api = gridsManager.createGrid('myGrid', {
            columnDefs,
            rowData: [{ athlete: 'body', sport: 'body', age: 0 }],
            pinnedTopRowData: topData,
            pinnedBottomRowData: bottomData,
        });
        const gridDiv = getGridElement(api)! as HTMLElement;

        for (const location of ['top', 'bottom'] as const) {
            const container = gridDiv.querySelector(`.ag-grid-pinned-${location}-rows-container`)!;
            const row = container.querySelector('.ag-row-pinned')!;
            const { top, height } = row.getBoundingClientRect();
            // The sole pinned row sits at its container's top, wherever the container itself is.
            expect({ location, top, height }).toEqual({
                location,
                top: container.getBoundingClientRect().top,
                height: mockGridLayout.rowHeight,
            });
        }
    });
    test.each(['top', 'bottom'] as const)(
        'clearing the %s pinned rows of a grid with no body rows frees their section',
        async (section) => {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs,
                rowData: [],
                pinnedTopRowData: section === 'top' ? topData : undefined,
                pinnedBottomRowData: section === 'bottom' ? bottomData : undefined,
            });
            const gridElement = getGridElement(api)!;
            const viewport = gridElement.querySelector<HTMLElement>('.ag-grid-viewport')!;
            const readSection = () => ({
                height: Number.parseFloat(viewport.style.getPropertyValue(`--ag-internal-${section}-rows-height`)),
                hasPinnedRows: gridElement.querySelector(`.ag-has-${section}-pinned-rows`) !== null,
            });
            await asyncSetTimeout(0);
            expect(readSection().hasPinnedRows).toBe(true);
            expect(readSection().height).toBeGreaterThan(0);

            api.setGridOption(section === 'top' ? 'pinnedTopRowData' : 'pinnedBottomRowData', []);
            await asyncSetTimeout(0);

            expect(readSection()).toEqual({ height: 0, hasPinnedRows: false });
        }
    );

    test('a rowHeight change raises no pinnedRowDataChanged; pinned row data set again raises one', async () => {
        let raised = 0;
        const api = gridsManager.createGrid('myGrid', {
            columnDefs,
            rowData: [],
            pinnedTopRowData: topData,
            onPinnedRowDataChanged: () => ++raised,
        });
        await asyncSetTimeout(0);
        raised = 0;

        api.setGridOption('rowHeight', 50);
        await asyncSetTimeout(0);
        expect(raised).toBe(0);

        api.setGridOption('pinnedTopRowData', [...topData]);
        await asyncSetTimeout(0);
        expect(raised).toBe(1);
    });
});

function assertBottomPinnedContainerAllowsStickyLanes(): void {
    const themingRelativePath = 'packages/ag-grid-community/src/theming/core/css/_general.css';
    let repoRoot = process.cwd();
    while (!existsSync(join(repoRoot, themingRelativePath))) {
        const parent = dirname(repoRoot);
        if (parent === repoRoot) {
            throw new Error(`Cannot locate repository root from cwd: ${process.cwd()}`);
        }
        repoRoot = parent;
    }
    const themingCss = readFileSync(join(repoRoot, themingRelativePath), 'utf8');
    const legacyScss = readFileSync(
        join(repoRoot, 'community-modules/styles/src/internal/base/parts/_common-structural.scss'),
        'utf8'
    );

    expect(themingCss).toMatch(/\.ag-grid-pinned-bottom-rows-container[\s\S]*?\{[^}]*overflow:\s*visible;/s);
    expect(legacyScss).toMatch(/\.ag-grid-pinned-bottom-rows-container[\s\S]*?\{[^}]*overflow:\s*visible;/s);
}
