import React, { StrictMode, useCallback, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';

import type { ColDef, FirstDataRenderedEvent, SetFilterUi } from 'ag-grid-community';
import { ClientSideRowModelModule, enableDevValidations } from 'ag-grid-community';
import {
    ColumnMenuModule,
    ColumnsToolPanelModule,
    ContextMenuModule,
    FiltersToolPanelModule,
    SetFilterModule,
} from 'ag-grid-enterprise';
import type { CustomCellRendererProps } from 'ag-grid-react';
import { AgGridProvider, AgGridReact } from 'ag-grid-react';

if (process.env.NODE_ENV !== 'production') {
    // Enable extended validations only for development
    enableDevValidations();
}

const modules = [
    ClientSideRowModelModule,
    SetFilterModule,

    ColumnMenuModule,
    ContextMenuModule,
    ColumnsToolPanelModule,
    FiltersToolPanelModule,
];

const colourCellRenderer = (props: CustomCellRendererProps) => {
    if (!props.value || props.value === '(Select All)') {
        return props.value;
    }

    const styles = {
        verticalAlign: 'middle',
        border: '1px solid black',
        margin: 3,
        display: 'inline-block',
        width: 10,
        height: 10,
        backgroundColor: props.value.toLowerCase(),
    };
    return (
        <AgGridProvider modules={modules}>
            <React.Fragment>
                <div style={styles} />
                {props.value}
            </React.Fragment>
        </AgGridProvider>
    );
};

const GridExample = () => {
    const gridRef = useRef<AgGridReact>(null);
    const containerStyle = useMemo(() => ({ width: '100%', height: '100%' }), []);
    const gridStyle = useMemo(() => ({ height: '100%', width: '100%' }), []);
    const [rowData, setRowData] = useState([
        { colour: 'Black' },
        { colour: 'BLACK' },
        { colour: 'black' },
        { colour: 'Red' },
        { colour: 'RED' },
        { colour: 'red' },
        { colour: 'Orange' },
        { colour: 'ORANGE' },
        { colour: 'orange' },
        { colour: 'White' },
        { colour: 'WHITE' },
        { colour: 'white' },
        { colour: 'Yellow' },
        { colour: 'YELLOW' },
        { colour: 'yellow' },
        { colour: 'Green' },
        { colour: 'GREEN' },
        { colour: 'green' },
        { colour: 'Purple' },
        { colour: 'PURPLE' },
        { colour: 'purple' },
    ]);
    const [columnDefs, setColumnDefs] = useState<ColDef[]>([
        {
            colId: 'insensitive',
            headerName: 'Case-Insensitive (default)',
            field: 'colour',
            filter: 'agSetColumnFilter',
            filterParams: {
                caseSensitive: false,
                cellRenderer: colourCellRenderer,
            },
        },
        {
            colId: 'sensitive',
            headerName: 'Case-Sensitive Values',
            field: 'colour',
            filter: 'agSetColumnFilter',
            filterParams: {
                caseSensitive: true,
                cellRenderer: colourCellRenderer,
            },
        },
        {
            colId: 'sensitiveSearch',
            headerName: 'Case-Sensitive Values + Search',
            field: 'colour',
            filter: 'agSetColumnFilter',
            filterParams: {
                caseSensitive: true,
                miniFilterCaseSensitive: true,
                cellRenderer: colourCellRenderer,
            },
        },
    ]);
    const defaultColDef = useMemo<ColDef>(() => {
        return {
            flex: 1,
            minWidth: 225,
            cellRenderer: colourCellRenderer,
            floatingFilter: true,
        };
    }, []);

    const onFirstDataRendered = useCallback((params: FirstDataRenderedEvent) => {
        gridRef.current!.api.getToolPanelInstance('filters')!.expandFilters();
    }, []);

    const setMiniFilters = useCallback((value: string | null) => {
        ['insensitive', 'sensitive', 'sensitiveSearch'].forEach((colId) => {
            gridRef.current!.api.getColumnFilterInstance<SetFilterUi>(colId).then((filter) => {
                filter!.setMiniFilter(value);
            });
        });
    }, []);

    const searchFor = useCallback(
        (text: string) => {
            const api = gridRef.current!.api;
            api.openToolPanel('filters');
            api.getToolPanelInstance('filters')!.expandFilters();
            setMiniFilters(text);
        },
        [setMiniFilters]
    );

    const clearSearches = useCallback(() => setMiniFilters(null), [setMiniFilters]);

    return (
        <AgGridProvider modules={modules}>
            <div style={containerStyle}>
                <div className="example-wrapper">
                    <div className="example-controls">
                        <div className="controls-row">
                            <button onClick={() => searchFor('black')}>Search for "black"</button>
                            <button onClick={() => searchFor('reen')}>Search for "reen"</button>
                            <button onClick={clearSearches}>Clear Searches</button>
                        </div>
                    </div>

                    <div style={gridStyle}>
                        <AgGridReact
                            ref={gridRef}
                            rowData={rowData}
                            columnDefs={columnDefs}
                            defaultColDef={defaultColDef}
                            sideBar={'filters'}
                            onFirstDataRendered={onFirstDataRendered}
                        />
                    </div>
                </div>
            </div>
        </AgGridProvider>
    );
};

const root = createRoot(document.getElementById('root')!);
root.render(
    <StrictMode>
        <GridExample />
    </StrictMode>
);
