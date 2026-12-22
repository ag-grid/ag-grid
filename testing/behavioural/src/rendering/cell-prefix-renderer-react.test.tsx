import { act, cleanup, render, waitFor } from '@testing-library/react';
import React, { useEffect } from 'react';
import { afterEach, describe, expect, it } from 'vitest';

import type { GridApi, GridReadyEvent } from 'ag-grid-community';
import { AllCommunityModule } from 'ag-grid-community';
import { AgGridReact } from 'ag-grid-react';
import type { CustomCellRendererProps } from 'ag-grid-react';

describe('React cellPrefixRenderer', () => {
    afterEach(() => cleanup());

    it('renders a React prefix before the value and passes it new props without remounting', async () => {
        let mounts = 0;
        const Prefix = (props: CustomCellRendererProps) => {
            useEffect(() => {
                mounts++;
            }, []);
            return <span className="test-prefix">[{props.value}]</span>;
        };

        const apiRef: { current?: GridApi } = {};
        const { container } = render(
            <AgGridReact
                rowData={[{ id: '0', a: 'x' }]}
                getRowId={(params) => params.data.id}
                columnDefs={[{ field: 'a', cellPrefixRenderer: Prefix }]}
                modules={[AllCommunityModule]}
                onGridReady={(e: GridReadyEvent) => {
                    apiRef.current = e.api;
                }}
            />
        );
        const describeCell = () => {
            const wrapper = container.querySelector('.ag-row[row-id="0"] [col-id="a"] .ag-cell-wrapper');
            return Array.from(wrapper?.children ?? [], (child) => `${child.classList[0]}:${child.textContent}`);
        };

        await waitFor(() => expect(describeCell()).toEqual(['ag-cell-prefix:[x]', 'ag-cell-value:x']));

        act(() => {
            apiRef.current!.getRowNode('0')!.setDataValue('a', 'z');
        });

        await waitFor(() => expect(describeCell()).toEqual(['ag-cell-prefix:[z]', 'ag-cell-value:z']));
        expect(mounts).toBe(1);
    });
});
