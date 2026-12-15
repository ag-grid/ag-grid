'use client';

import React, { StrictMode, useState } from 'react';
import { createRoot } from 'react-dom/client';

import type { ColDef } from 'ag-grid-community';
import { ClientSideRowModelModule, enableDevValidations } from 'ag-grid-community';
import { AgGridProvider, AgGridReact } from 'ag-grid-react';

if (process.env.NODE_ENV !== 'production') {
    // Enable extended validations only for development
    enableDevValidations();
}

const modules = [ClientSideRowModelModule];
export function GridExample() {
    const [show, setShow] = useState(true);
    const [visibility, setVisibility] = useState<any>('visible');

    return (
        <AgGridProvider modules={modules}>
            <div style={{ height: '100%' }}>
                <button
                    onClick={() => {
                        setVisibility('hidden');
                        const scroller = document.querySelector('.ag-grid-viewport')!;
                        scroller.scrollTop += 50;
                        setTimeout(() => {
                            setShow(false); // Simulating _disposal_ of the Ag-Grid
                            setTimeout(() => {
                                // Simulating the removal of DOM api (which happens in vitest between tests)
                                (window as any).clearInterval = undefined;
                                (window as any).setTimeout = undefined;
                                (window as any).setInterval = undefined;
                                (window as any).clearTimeout = undefined;
                            }, 50);
                        }, 50);
                    }}
                >
                    Destroy
                </button>
                <div style={{ height: '60%', visibility }}>{show && <GridWrapper />}</div>
            </div>
        </AgGridProvider>
    );
}

function GridWrapper() {
    // These are purposefully not stable references to trigger the issue
    // as we then get property changes triggered on the grid at the same time as it is being destroyed.
    const rowData = [
        { make: 'Tesla', model: 'Model Y', price: 64950, electric: true },
        { make: 'Ford', model: 'F-Series', price: 33850, electric: false },
        { make: 'Toyota', model: 'Corolla', price: 29600, electric: false },
        { make: 'Tesla', model: 'Model Y', price: 64950, electric: true },
    ];

    const colDefs: ColDef[] = [{ field: 'make' }, { field: 'model' }, { field: 'price' }, { field: 'electric' }];

    return <AgGridReact rowData={rowData} columnDefs={colDefs} />;
}
const root = createRoot(document.getElementById('root')!);
root.render(
    <StrictMode>
        <GridExample />
    </StrictMode>
);
/** TEAR DOWN START **/
// The Destroy button removes the timer APIs, which React needs to unmount, so restore them first.
const timerApis = {
    setTimeout: window.setTimeout,
    clearTimeout: window.clearTimeout,
    setInterval: window.setInterval,
    clearInterval: window.clearInterval,
};
(window as any).tearDownExample = () => {
    Object.assign(window, timerApis);
    root.unmount();
};
/** TEAR DOWN END **/
