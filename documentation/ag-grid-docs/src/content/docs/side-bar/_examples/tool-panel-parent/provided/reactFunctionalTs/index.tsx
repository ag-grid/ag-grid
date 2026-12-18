'use client';

import React, { StrictMode, useCallback, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';

import type { ColumnsToolPanelUserParams } from 'ag-grid-community';
import type { ColDef } from 'ag-grid-enterprise';
import {
    ClientSideRowModelModule,
    ColumnsToolPanelModule,
    NewFiltersToolPanelModule,
    NumberFilterModule,
    PivotModule,
    SetFilterModule,
    TextFilterModule,
    enableDevValidations,
} from 'ag-grid-enterprise';
import { AgGridProvider, AgGridReact } from 'ag-grid-react';

import './styles.css';

if (process.env.NODE_ENV !== 'production') {
    // Enable extended validations only for development
    enableDevValidations();
}

const modules = [
    NumberFilterModule,
    ClientSideRowModelModule,
    ColumnsToolPanelModule,
    NewFiltersToolPanelModule,
    SetFilterModule,
    PivotModule,
    TextFilterModule,
];

const GridExample = () => {
    const gridRef = useRef<AgGridReact>(null);
    const containerStyle = useMemo(() => ({ width: '100%', height: '100%' }), []);
    const gridStyle = useMemo(() => ({ height: '100%', width: '100%' }), []);
    const popupRef = useRef<HTMLDivElement>(null);
    const popupContentRef = useRef<HTMLDivElement>(null);
    const drawerRef = useRef<HTMLDivElement>(null);
    const drawerContentRef = useRef<HTMLDivElement>(null);
    const [popupParent, setPopupParent] = useState<HTMLElement | null>(document.body);
    const [columnDefs, setColumnDefs] = useState<ColDef[]>([
        { field: 'athlete', filter: 'agTextColumnFilter', minWidth: 200 },
        { field: 'country', minWidth: 180 },
        { field: 'date', minWidth: 150 },
        { field: 'gold', minWidth: 150 },
        { field: 'silver', minWidth: 150 },
    ]);
    const defaultColDef = useMemo(() => ({ flex: 1, minWidth: 100, filter: true }), []);
    const autoGroupColumnDef = useMemo(() => ({ minWidth: 200 }), []);

    const { data, loading } = useFetchJson('https://www.ag-grid.com/example-assets/olympic-winners.json');

    const columnsToolPanel = useMemo(() => {
        return {
            id: 'columns',
            labelDefault: 'Popup',
            labelKey: 'columns',
            iconKey: 'columnsToolPanel',
            toolPanel: 'agColumnsToolPanel',
            toolPanelParams: {
                suppressRowGroups: true,
                suppressValues: true,
                suppressPivotMode: true,
            } as ColumnsToolPanelUserParams,
            parent: popupContentRef.current,
        };
    }, [popupRef.current, popupContentRef.current]);

    const filtersToolPanel = useMemo(
        () => ({
            id: 'filters',
            labelDefault: 'Drawer',
            labelKey: 'filters',
            iconKey: 'filter',
            toolPanel: 'agNewFiltersToolPanel',
        }),
        []
    );
    const sideBar = useMemo(
        () => ({
            toolPanels: [columnsToolPanel, filtersToolPanel],
            hideButtons: true,
            hiddenByDefault: true,
        }),
        [columnsToolPanel, filtersToolPanel]
    );

    const closePopup = useCallback(() => {
        const drawer = popupRef.current!;
        drawer.classList.toggle('active', false);
        gridRef.current!.api.closeToolPanel();
    }, [popupRef.current]);

    const closeDrawer = useCallback(() => {
        const drawer = drawerRef.current!;
        drawer.classList.toggle('active', false);
        gridRef.current!.api.closeToolPanel();
    }, [drawerRef.current]);

    const openPopup = useCallback(() => {
        closeDrawer();
        const popup = popupRef.current!;
        popup.classList.toggle('active', true);
        gridRef.current!.api.openToolPanel(columnsToolPanel.id);
    }, [popupRef.current, closeDrawer, columnsToolPanel]);

    const openDrawer = useCallback(() => {
        closePopup();
        const drawer = drawerRef.current!;
        drawer.classList.toggle('active', true);
        gridRef.current!.api.openToolPanel(filtersToolPanel.id, drawerContentRef.current);
    }, [drawerRef, closePopup, filtersToolPanel]);

    return (
        <AgGridProvider modules={modules}>
            <div style={containerStyle}>
                <div id="wrapper" className="example-wrapper">
                    <div className="example-header example-controls">
                        <div className="controls-row">
                            <button onClick={openPopup}>Open Columns Tool Panel</button>
                            <button onClick={openDrawer}>Open Filters Tool Panel</button>
                        </div>
                    </div>

                    <div style={gridStyle}>
                        <AgGridReact
                            enableFilterHandlers
                            ref={gridRef}
                            rowData={data}
                            loading={loading}
                            popupParent={popupParent}
                            columnDefs={columnDefs}
                            defaultColDef={defaultColDef}
                            autoGroupColumnDef={autoGroupColumnDef}
                            sideBar={sideBar}
                        />
                    </div>
                </div>

                <div id="popup" ref={popupRef}>
                    <div className="inner">
                        <div className="example-controls">
                            <div className="controls-row">
                                <button onClick={closePopup}>Close</button>
                            </div>
                        </div>
                        <div className="content" ref={popupContentRef}></div>
                    </div>
                </div>

                <div id="drawer" ref={drawerRef}>
                    <div className="inner">
                        <div className="example-controls">
                            <div className="controls-row">
                                <button onClick={closeDrawer}>Close</button>
                            </div>
                        </div>
                        <div className="content" ref={drawerContentRef}></div>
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
