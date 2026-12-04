import { act, cleanup, render, waitFor } from '@testing-library/react';
import React, { useEffect } from 'react';

import type { GridApi, ICellRendererComp, ICellRendererParams } from 'ag-grid-community';
import {
    ClientSideRowModelModule,
    ModuleRegistry,
    RenderApiModule,
    RowApiModule,
    RowStyleModule,
} from 'ag-grid-community';
import { RowGroupingModule } from 'ag-grid-enterprise';
import { AgGridReact } from 'ag-grid-react';

const events: string[] = [];
let refuseRefresh: string | null = null;

class SectionRenderer implements ICellRendererComp {
    private readonly eGui = document.createElement('div');
    public section = '';

    public init(params: ICellRendererParams): void {
        this.section = params.pinned ?? 'center';
        events.push(`init ${this.section} ${params.data.v}`);
    }

    public getGui(): HTMLElement {
        return this.eGui;
    }

    public refresh(params: ICellRendererParams): boolean {
        events.push(`refresh ${this.section} ${params.pinned ?? 'center'} ${params.data.v}`);
        return this.section !== refuseRefresh;
    }
}

describe('embedded full width row refresh (React)', () => {
    beforeAll(() => {
        ModuleRegistry.registerModules([
            ClientSideRowModelModule,
            RenderApiModule,
            RowApiModule,
            RowGroupingModule,
            RowStyleModule,
        ]);
    });

    afterEach(() => {
        cleanup();
        events.length = 0;
        refuseRefresh = null;
    });

    test('an update refreshes every section with its own params, and any section that refuses redraws the row', async () => {
        let api: GridApi | undefined;
        render(
            <AgGridReact
                columnDefs={[{ colId: 'l', pinned: 'left' }, { field: 'v' }, { colId: 'r', pinned: 'right' }]}
                rowData={[{ id: '1', v: 'a' }]}
                getRowId={(params) => params.data.id}
                isFullWidthRow={() => true}
                embedFullWidthRows
                fullWidthCellRenderer={SectionRenderer}
                onGridReady={(e) => {
                    api = e.api;
                }}
            />
        );
        await waitFor(() => expect([...events].sort()).toEqual(['init center a', 'init left a', 'init right a']));

        events.length = 0;
        act(() => api!.getRowNode('1')!.setData({ id: '1', v: 'b' }));
        await waitFor(() =>
            expect(events).toEqual(['refresh left left b', 'refresh center center b', 'refresh right right b'])
        );

        for (const [refuser, v] of [
            ['left', 'c'],
            ['center', 'd'],
            ['right', 'e'],
        ]) {
            events.length = 0;
            refuseRefresh = refuser;
            act(() => api!.getRowNode('1')!.setData({ id: '1', v }));
            await waitFor(() =>
                expect(events.slice(3).sort()).toEqual([`init center ${v}`, `init left ${v}`, `init right ${v}`])
            );
            expect(events.slice(0, 3)).toEqual([
                `refresh left left ${v}`,
                `refresh center center ${v}`,
                `refresh right right ${v}`,
            ]);
        }
    });

    test('in print layout a full width row has only a centre renderer, which an update refreshes', async () => {
        let api: GridApi | undefined;
        render(
            <AgGridReact
                columnDefs={[{ colId: 'l', pinned: 'left' }, { field: 'v' }, { colId: 'r', pinned: 'right' }]}
                rowData={[{ id: '1', v: 'a' }]}
                getRowId={(params) => params.data.id}
                isFullWidthRow={() => true}
                domLayout="print"
                fullWidthCellRenderer={SectionRenderer}
                onGridReady={(e) => {
                    api = e.api;
                }}
            />
        );
        await waitFor(() => expect(events).toEqual(['init center a']));

        events.length = 0;
        act(() => api!.getRowNode('1')!.setData({ id: '1', v: 'b' }));
        await waitFor(() => expect(events).toEqual(['refresh center center b']));
    });

    test('refreshCells updates a group row renderer and its row styling without remounting it', async () => {
        let mounts = 0;
        const GroupRow = (params: ICellRendererParams) => {
            useEffect(() => {
                ++mounts;
            }, []);
            return (
                <span className="group-label">
                    {params.context.label} {params.node.key}
                </span>
            );
        };
        let api: GridApi | undefined;
        const container = render(
            <AgGridReact
                columnDefs={[{ field: 'g', rowGroup: true, hide: true }, { field: 'v' }]}
                rowData={[{ id: '1', g: 'x', v: 'a' }]}
                getRowId={(params) => params.data.id}
                groupDisplayType="groupRows"
                groupRowRenderer={GroupRow}
                context={{ label: 'one' }}
                getRowClass={(params) => `context-${params.context.label}`}
                getRowStyle={(params) => ({ color: params.context.label === 'two' ? 'red' : 'blue' })}
                rowClassRules={{ 'highlighted-group': (params) => params.context.label === 'two' }}
                onGridReady={(e) => {
                    api = e.api;
                }}
            />
        ).container;
        const label = () => container.querySelector('.group-label')?.textContent;
        await waitFor(() => expect(label()).toBe('one x'));
        const row = container.querySelector<HTMLElement>('.ag-full-width-row')!;
        expect(row.classList).toContain('context-one');
        expect(row.classList).not.toContain('highlighted-group');
        expect(row.style.color).toBe('blue');

        act(() => {
            api!.setGridOption('context', { label: 'two' });
            api!.refreshCells({ rowNodes: [api!.getDisplayedRowAtIndex(0)!] });
        });
        await waitFor(() => expect(label()).toBe('two x'));
        expect(container.querySelector('.ag-full-width-row')).toBe(row);
        expect(row.classList).toContain('context-two');
        expect(row.classList).toContain('highlighted-group');
        expect(row.style.color).toBe('red');
        act(() => {
            api!.setGridOption('context', { label: 'three' });
            api!.refreshCells({ rowNodes: [api!.getDisplayedRowAtIndex(0)!] });
        });
        await waitFor(() => expect(label()).toBe('three x'));
        expect(row.classList).not.toContain('highlighted-group');
        expect(row.style.color).toBe('blue');
        expect(mounts).toBe(1);
    });

    test('refreshCells updates an embedded group row renderer in every section without remounting it', async () => {
        let mounts = 0;
        const GroupRow = (params: ICellRendererParams) => {
            useEffect(() => {
                ++mounts;
            }, []);
            return (
                <span className="group-label">
                    {params.context.label} {params.pinned ?? 'center'}
                </span>
            );
        };
        let api: GridApi | undefined;
        const container = render(
            <AgGridReact
                columnDefs={[
                    { field: 'g', rowGroup: true, hide: true },
                    { colId: 'l', pinned: 'left' },
                    { field: 'v' },
                    { colId: 'r', pinned: 'right' },
                ]}
                rowData={[{ id: '1', g: 'x', v: 'a' }]}
                getRowId={(params) => params.data.id}
                groupDisplayType="groupRows"
                embedFullWidthRows
                groupRowRenderer={GroupRow}
                context={{ label: 'one' }}
                onGridReady={(e) => {
                    api = e.api;
                }}
            />
        ).container;
        const labels = () => [...container.querySelectorAll('.group-label')].map((e) => e.textContent).sort();
        await waitFor(() => expect(labels()).toEqual(['one center', 'one left', 'one right']));

        act(() => {
            api!.setGridOption('context', { label: 'two' });
            api!.refreshCells({ rowNodes: [api!.getDisplayedRowAtIndex(0)!] });
        });
        await waitFor(() => expect(labels()).toEqual(['two center', 'two left', 'two right']));
        expect(mounts).toBe(3);
    });

    test('getCellRendererInstances returns every section renderer of an embedded row, and the one of a full width row', async () => {
        const apis: GridApi[] = [];
        for (let i = 0; i < 2; ++i) {
            const embedFullWidthRows = i === 0;
            render(
                <AgGridReact
                    columnDefs={[{ colId: 'l', pinned: 'left' }, { field: 'v' }, { colId: 'r', pinned: 'right' }]}
                    rowData={[{ id: '1', v: 'a' }]}
                    isFullWidthRow={() => true}
                    embedFullWidthRows={embedFullWidthRows}
                    fullWidthCellRenderer={SectionRenderer}
                    onGridReady={(e) => {
                        apis[i] = e.api;
                    }}
                />
            );
        }
        await waitFor(() => expect(events.length).toBe(4));

        const sections = (api: GridApi) =>
            api
                .getCellRendererInstances()
                .map((r) => (r as SectionRenderer).section)
                .sort();
        expect(apis.map(sections)).toEqual([['center', 'left', 'right'], ['center']]);
    });
});
