import type {
    AgComponentSelectorType,
    AgEventTypeParams,
    AgGridCommon,
    BeanCollection,
    GridOptionsService,
    GridOptionsWithDefaults,
    IRichCellEditorRendererParams,
    RichSelectParams,
} from 'ag-grid-community';
import {
    _STOP_PROPAGATION_CALLBACKS,
    _addGridCommonParams,
    _consoleError,
    _getEditorRendererDetails,
} from 'ag-grid-community';

import type { AgRichSelectCallbacks } from '../agStack/agRichSelect';
import { AgRichSelect } from '../agStack/agRichSelect';
import richSelectCSS from './richSelect.css';

function createRichSelectCallbacks<TValue>(params: RichSelectParams<TValue>): AgRichSelectCallbacks<BeanCollection> {
    const { cellRenderer, cellRendererParams } = params ?? {};
    return {
        stopPropagation: _STOP_PROPAGATION_CALLBACKS,
        logError: (error) => _consoleError('Rich Select', error),
        hasValueRenderer: !!cellRenderer,
        createValueRenderer: cellRenderer
            ? (beans, rendererParams) =>
                  _getEditorRendererDetails<RichSelectParams<TValue>, IRichCellEditorRendererParams<TValue>>(
                      beans.userCompFactory,
                      params,
                      _addGridCommonParams(beans.gos, {
                          ...rendererParams,
                          cellRendererParams,
                          setTooltip: (value: string, shouldDisplayTooltip: () => boolean) => {
                              beans.gos.assertModuleRegistered('Tooltip', 3);
                              rendererParams.setTooltip(value, shouldDisplayTooltip);
                          },
                      })
                  )?.newAgStackInstance()
            : undefined,
    };
}

/** The grid's rich select: adds cell renderers, grid tooltips and event handling, and the grid theme defaults. */
export class RichSelect<TValue = any> extends AgRichSelect<
    BeanCollection,
    GridOptionsWithDefaults,
    AgEventTypeParams,
    AgGridCommon<any, any>,
    GridOptionsService,
    AgComponentSelectorType,
    TValue
> {
    constructor(params: RichSelectParams<TValue>) {
        super(
            {
                ...params,
                maxPickerHeight: params?.maxPickerHeight ?? 'calc(var(--ag-row-height) * 6.5)',
                pillBackgroundColor: 'var(--ag-select-cell-background-color)',
                pillBorder: 'var(--ag-select-cell-border)',
            },
            createRichSelectCallbacks(params)
        );
        this.registerCSS(richSelectCSS);
    }
}
