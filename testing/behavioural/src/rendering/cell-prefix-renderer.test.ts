import { waitFor } from '@testing-library/dom';
import { TestGridsManager } from 'ag-test-utils';

import type { ColDef, GridApi, ICellRendererComp, ICellRendererParams } from 'ag-grid-community';
import { RowDragModule, TextEditorModule, getGridElement } from 'ag-grid-community';
import { FindModule } from 'ag-grid-enterprise';

let inits = 0;
let refreshedWith: unknown[] = [];

class TestPrefix implements ICellRendererComp {
    private readonly eGui = document.createElement('span');

    public init(params: ICellRendererParams): void {
        inits++;
        this.eGui.className = 'test-prefix';
        this.eGui.textContent = `[${params.value}]`;
    }

    public getGui(): HTMLElement {
        return this.eGui;
    }

    public refresh(params: ICellRendererParams): boolean {
        refreshedWith.push(params.value);
        this.eGui.textContent = `[${params.value}]`;
        return true;
    }
}

class NoRefreshPrefix extends TestPrefix {
    public override refresh(): boolean {
        return false;
    }
}

describe('cellPrefixRenderer', () => {
    const gridMgr = new TestGridsManager({
        includeDefaultModules: true,
        modules: [FindModule, RowDragModule, TextEditorModule],
    });

    beforeEach(() => {
        inits = 0;
        refreshedWith = [];
    });

    afterEach(() => {
        gridMgr.reset();
    });

    function getCell(api: GridApi, colId: string): HTMLElement {
        return getGridElement(api)!.querySelector<HTMLElement>(`.ag-row[row-id="0"] [col-id="${colId}"]`)!;
    }

    /** The cell's content, in order, as `prefix:<text>`, `value:<text>` or the class of another control. */
    function describeCell(api: GridApi, colId: string): string[] {
        const wrapper = getCell(api, colId).querySelector('.ag-cell-wrapper');
        if (!wrapper) {
            return [`unwrapped:${getCell(api, colId).textContent}`];
        }
        return Array.from(wrapper.children, (child) => {
            if (child.classList.contains('ag-cell-prefix')) {
                return `prefix:${child.textContent}`;
            }
            if (child.classList.contains('ag-cell-value')) {
                return `value:${child.textContent}`;
            }
            return child.classList[0];
        });
    }

    function createGrid(columnDefs: ColDef[], value = 'x'): Promise<GridApi> {
        return gridMgr.createGridAndWait('cellPrefix', {
            columnDefs,
            rowData: [{ id: '0', a: value, b: 'y' }],
            getRowId: (params) => params.data.id,
        });
    }

    test('shows the prefix before the value, and leaves columns without one unwrapped', async () => {
        const api = await createGrid([{ field: 'a', cellPrefixRenderer: TestPrefix }, { field: 'b' }]);

        await waitFor(() => expect(describeCell(api, 'a')).toEqual(['prefix:[x]', 'value:x']));
        expect(describeCell(api, 'b')).toEqual(['unwrapped:y']);
        expect(getCell(api, 'b').classList).toContain('ag-cell-value');
    });

    test('refreshes the same prefix instance with the new value', async () => {
        const api = await createGrid([{ field: 'a', cellPrefixRenderer: TestPrefix }]);
        await waitFor(() => expect(describeCell(api, 'a')).toEqual(['prefix:[x]', 'value:x']));

        api.getRowNode('0')!.setDataValue('a', 'z');

        await waitFor(() => expect(describeCell(api, 'a')).toEqual(['prefix:[z]', 'value:z']));
        expect(refreshedWith).toEqual(['z']);
        expect(inits).toBe(1);
    });

    test('recreates a prefix whose refresh returns false', async () => {
        const api = await createGrid([{ field: 'a', cellPrefixRenderer: NoRefreshPrefix }]);
        await waitFor(() => expect(describeCell(api, 'a')).toEqual(['prefix:[x]', 'value:x']));

        api.getRowNode('0')!.setDataValue('a', 'z');

        await waitFor(() => expect(describeCell(api, 'a')).toEqual(['prefix:[z]', 'value:z']));
        expect(inits).toBe(2);
    });

    test('accepts a function, and a selector that can choose no prefix for a row', async () => {
        const api = await createGrid([
            {
                field: 'a',
                cellPrefixRendererSelector: (params) =>
                    params.value === 'x' ? { component: (p: ICellRendererParams) => `icon-${p.value}` } : undefined,
            },
        ]);
        await waitFor(() => expect(describeCell(api, 'a')).toEqual(['prefix:icon-x', 'value:x']));

        api.getRowNode('0')!.setDataValue('a', 'z');

        await waitFor(() => expect(describeCell(api, 'a')).toEqual(['prefix:', 'value:z']));
    });

    test('keeps Find highlighting the value', async () => {
        const api = await createGrid([{ field: 'a', cellPrefixRenderer: TestPrefix }], 'apple');

        api.setGridOption('findSearchValue', 'pp');

        await waitFor(() =>
            expect(getCell(api, 'a').querySelector('.ag-cell-value .ag-find-match')?.textContent).toBe('pp')
        );
        expect(describeCell(api, 'a')).toEqual(['prefix:[apple]', 'value:apple']);
    });

    test('sits between the row drag handle and the value', async () => {
        const api = await createGrid([{ field: 'a', rowDrag: true, cellPrefixRenderer: TestPrefix }]);

        await waitFor(() => expect(describeCell(api, 'a')).toEqual(['ag-drag-handle', 'prefix:[x]', 'value:x']));
    });

    test('adds and removes the prefix when the column definition changes', async () => {
        const api = await createGrid([{ field: 'a' }]);
        expect(describeCell(api, 'a')).toEqual(['unwrapped:x']);

        api.setGridOption('columnDefs', [{ field: 'a', cellPrefixRenderer: TestPrefix }]);
        await waitFor(() => expect(describeCell(api, 'a')).toEqual(['prefix:[x]', 'value:x']));

        api.setGridOption('columnDefs', [{ field: 'a' }]);
        await waitFor(() => expect(describeCell(api, 'a')).toEqual(['unwrapped:x']));
    });

    test('is hidden while the cell is edited inline, and shown again after', async () => {
        const api = await createGrid([{ field: 'a', editable: true, cellPrefixRenderer: TestPrefix }]);
        await waitFor(() => expect(describeCell(api, 'a')).toEqual(['prefix:[x]', 'value:x']));

        api.startEditingCell({ rowIndex: 0, colKey: 'a' });
        await waitFor(() => expect(getCell(api, 'a').querySelector('input')).not.toBeNull());
        expect(getCell(api, 'a').querySelector('.ag-cell-prefix')).toBeNull();

        api.stopEditing();
        await waitFor(() => expect(describeCell(api, 'a')).toEqual(['prefix:[x]', 'value:x']));
    });
});
