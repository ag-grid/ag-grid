import { _observeResize } from 'ag-stack';
import React, { forwardRef, useCallback, useContext, useImperativeHandle, useMemo, useRef, useState } from 'react';

import type {
    GridApi,
    GridOptions,
    IDetailCellRenderer,
    IDetailCellRendererCtrl,
    IDetailCellRendererParams,
} from 'ag-grid-community';
import { _getGridRegisteredModules, _isClientSideRowModel, _isServerSideRowModel } from 'ag-grid-community';

import type { InternalAgGridReactProps } from '../../shared/interfaces';
import { BeansContext } from '../beansContext';
import { CssClasses } from '../utils';

export function createDetailCellRenderer(GridComponent: React.ComponentType<InternalAgGridReactProps>) {
    return forwardRef((props: IDetailCellRendererParams, ref: any) => {
        const beans = useContext(BeansContext);
        const { registry, context, gos, rowModel } = beans;

        const [cssClasses, setCssClasses] = useState<CssClasses>(() => new CssClasses());
        const [gridCssClasses, setGridCssClasses] = useState<CssClasses>(() => new CssClasses());
        const [detailGridOptions, setDetailGridOptions] = useState<GridOptions>();
        const [detailRowData, setDetailRowData] = useState<any[]>();

        const ctrlRef = useRef<IDetailCellRendererCtrl>();
        const eGuiRef = useRef<HTMLDivElement | null>(null);

        const resizeObserverDestroyFunc = useRef<() => void>();

        const parentModules = useMemo(
            () => _getGridRegisteredModules(props.api.getGridId(), detailGridOptions?.rowModelType ?? 'clientSide'),
            [props]
        );
        const topClassName = useMemo(() => cssClasses.toString() + ' ag-details-row', [cssClasses]);
        const gridClassName = useMemo(() => gridCssClasses.toString() + ' ag-details-grid', [gridCssClasses]);

        if (ref) {
            useImperativeHandle(ref, () => ({
                refresh() {
                    return ctrlRef.current?.refresh() ?? false;
                },
            }));
        }

        if (props.template) {
            beans.log.warn(230);
        }

        const setRef = useCallback((eRef: HTMLDivElement | null) => {
            eGuiRef.current = eRef;

            if (!eRef || context.isDestroyed()) {
                ctrlRef.current = context.destroyBean(ctrlRef.current);
                resizeObserverDestroyFunc.current?.();
                return;
            }

            const compProxy: IDetailCellRenderer = {
                toggleCss: (name: string, on: boolean) => setCssClasses((prev) => prev.setClass(name, on)),
                toggleDetailGridCss: (name: string, on: boolean) =>
                    setGridCssClasses((prev) => prev.setClass(name, on)),
                setDetailGrid: (gridOptions) => setDetailGridOptions(gridOptions),
                setRowData: (rowData) => setDetailRowData(rowData),
                getGui: () => eGuiRef.current!,
            };

            const ctrl = registry.createDynamicBean<IDetailCellRendererCtrl>('detailCellRendererCtrl', true);
            if (!ctrl) {
                return;
            } // should never happen, means master/detail module not loaded
            context.createBean(ctrl);

            ctrl.init(compProxy, props);

            ctrlRef.current = ctrl;

            if (gos.get('detailRowAutoHeight')) {
                const checkRowSizeFunc = () => {
                    // when disposed, current is null, so nothing to do, and the resize observer will
                    // be disposed of soon
                    if (eGuiRef.current == null) {
                        return;
                    }

                    const clientHeight = eGuiRef.current.clientHeight;

                    // if the UI is not ready, the height can be 0, which we ignore, as otherwise a flicker will occur
                    // as UI goes from the default height, to 0, then to the real height as UI becomes ready. this means
                    // it's not possible for have 0 as auto-height, however this is an improbable use case, as even an
                    // empty detail grid would still have some styling around it giving at least a few pixels.
                    if (clientHeight != null && clientHeight > 0) {
                        // we do the update in a timeout, to make sure we are not calling from inside the grid
                        // doing another update
                        const updateRowHeightFunc = () => {
                            props.node.setRowHeight(clientHeight);
                            if (_isClientSideRowModel(gos, rowModel) || _isServerSideRowModel(gos, rowModel)) {
                                rowModel.onRowHeightChanged();
                            }
                        };
                        setTimeout(updateRowHeightFunc, 0);
                    }
                };

                resizeObserverDestroyFunc.current = _observeResize(beans, eRef, checkRowSizeFunc);
                checkRowSizeFunc();
            }
        }, []);

        const registerGridApi = useCallback((api: GridApi) => {
            ctrlRef.current?.registerDetailWithMaster(api);
        }, []);

        return (
            <div className={topClassName} ref={setRef} role={props.pinned == null ? 'gridcell' : undefined}>
                {detailGridOptions && (
                    <GridComponent
                        className={gridClassName}
                        {...detailGridOptions}
                        modules={parentModules}
                        rowData={detailRowData}
                        passGridApi={registerGridApi}
                        hasAncestorStyledRoot
                    />
                )}
            </div>
        );
    });
}
