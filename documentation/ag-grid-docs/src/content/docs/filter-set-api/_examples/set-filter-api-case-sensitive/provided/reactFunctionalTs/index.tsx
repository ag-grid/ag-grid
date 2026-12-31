import React, { StrictMode, useCallback, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';

import type { ColDef, FirstDataRenderedEvent, SetFilterHandler, SetFilterUserParams } from 'ag-grid-community';
import { ClientSideRowModelModule, enableDevValidations } from 'ag-grid-community';
import { ColumnMenuModule, ContextMenuModule, FiltersToolPanelModule, SetFilterModule } from 'ag-grid-enterprise';
import type { CustomCellRendererProps } from 'ag-grid-react';
import { AgGridProvider, AgGridReact } from 'ag-grid-react';

import { getData } from './data';

if (process.env.NODE_ENV !== 'production') {
    // Enable extended validations only for development
    enableDevValidations();
}

const modules = [
    ClientSideRowModelModule,
    SetFilterModule,
    ColumnMenuModule,
    ContextMenuModule,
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
        <React.Fragment>
            <div style={styles} />
            {props.value}
        </React.Fragment>
    );
};

const FILTER_TYPES: Record<string, string> = {
    insensitive: 'colour',
    sensitive: 'colour_1',
};

const MANGLED_COLOURS = ['ReD', 'OrAnGe', 'WhItE', 'YeLlOw'];

const GridExample = () => {
    const gridRef = useRef<AgGridReact>(null);
    const containerStyle = useMemo(() => ({ width: '100%', height: '100%' }), []);
    const gridStyle = useMemo(() => ({ height: '100%', width: '100%' }), []);
    const [rowData, setRowData] = useState(getData());
    const [columnDefs, setColumnDefs] = useState<ColDef[]>([
        {
            headerName: 'Case-Insensitive (default)',
            field: 'colour',
            filter: 'agSetColumnFilter',
            filterParams: {
                caseSensitive: false,
                cellRenderer: colourCellRenderer,
            } as SetFilterUserParams,
        },
        {
            headerName: 'Case-Sensitive Values',
            field: 'colour',
            filter: 'agSetColumnFilter',
            filterParams: {
                caseSensitive: true,
                cellRenderer: colourCellRenderer,
            } as SetFilterUserParams,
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

    const setModel = useCallback((type: string) => {
        gridRef.current!.api.setColumnFilterModel(FILTER_TYPES[type], { values: MANGLED_COLOURS }).then(() => {
            gridRef.current!.api.onFilterChanged();
        });
    }, []);

    const getModel = useCallback((type: string) => {
        console.log(JSON.stringify(gridRef.current!.api.getColumnFilterModel(FILTER_TYPES[type]), null, 2));
    }, []);

    const setFilterValues = useCallback((type: string) => {
        const handler = gridRef.current!.api.getColumnFilterHandler<SetFilterHandler>(FILTER_TYPES[type]);
        handler!.setFilterValues(MANGLED_COLOURS);
    }, []);

    const getValues = useCallback((type: string) => {
        const handler = gridRef.current!.api.getColumnFilterHandler<SetFilterHandler>(FILTER_TYPES[type]);
        console.log(JSON.stringify(handler!.getFilterValues(), null, 2));
    }, []);

    const reset = useCallback((type: string) => {
        const handler = gridRef.current!.api.getColumnFilterHandler<SetFilterHandler>(FILTER_TYPES[type]);
        handler!.resetFilterValues();
        gridRef.current!.api.setColumnFilterModel(FILTER_TYPES[type], null).then(() => {
            gridRef.current!.api.onFilterChanged();
        });
    }, []);

    return (
        <AgGridProvider modules={modules}>
            <div style={containerStyle}>
                <div className="example-wrapper">
                    <div className="example-header example-controls">
                        <div className="controls-row">
                            Case-Insensitive:
                            <button onClick={() => setModel('insensitive')}>API: setModel() - mismatching case</button>
                            <button onClick={() => getModel('insensitive')}>API: getModel()</button>
                        </div>
                        <div className="controls-row">
                            <button onClick={() => setFilterValues('insensitive')}>
                                API: setFilterValues() - mismatching case
                            </button>
                            <button onClick={() => getValues('insensitive')}>API: getFilterValues()</button>
                            <button onClick={() => reset('insensitive')}>Reset</button>
                        </div>
                        <div className="controls-row" style={{ paddingTop: '10px' }}>
                            Case-Sensitive Values:
                            <button onClick={() => setModel('sensitive')}>API: setModel() - mismatching case</button>
                            <button onClick={() => getModel('sensitive')}>API: getModel()</button>
                        </div>
                        <div className="controls-row">
                            <button onClick={() => setFilterValues('sensitive')}>
                                API: setFilterValues() - mismatching case
                            </button>
                            <button onClick={() => getValues('sensitive')}>API: getFilterValues()</button>
                            <button onClick={() => reset('sensitive')}>Reset</button>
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
