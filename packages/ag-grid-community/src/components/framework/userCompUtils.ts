import type { IComponent } from 'ag-stack';

import type { BeanCollection } from '../../context/context';
import type { IDragAndDropImageComponent, IDragAndDropImageParams } from '../../dragAndDrop/dragAndDropImageComponent';
import type { ColDef, ColGroupDef } from '../../entities/colDef';
import type {
    IFloatingFilterComp,
    IFloatingFilterParams,
    IFloatingFilterParent,
} from '../../filter/floating/floatingFilter';
import { _isAuthorFloatingFilter } from '../../filter/floating/floatingFilterMapper';
import { _warnLegacyFilterMode } from '../../filter/legacyFilterMode';
import type {
    IHeaderGroupComp,
    IHeaderGroupParams,
    IInnerHeaderGroupComponent,
} from '../../headerRendering/cells/columnGroup/agColumnGroupHeader';
import type { IDateComp, IDateParams } from '../../interfaces/dateComponent';
import type { ICellEditorComp, ICellEditorParams } from '../../interfaces/iCellEditor';
import type { AgGridCommon } from '../../interfaces/iCommon';
import type {
    IFilterComp,
    IFilterDef,
    IFilterParams,
    SharedFilterParams,
    SharedFilterUi,
} from '../../interfaces/iFilter';
import { isColumnFilterComp } from '../../interfaces/iFilter';
import type { IHeaderComp, IHeaderParams, IInnerHeaderComponent } from '../../interfaces/iHeader';
import type { ILoadingCellRendererComp } from '../../interfaces/iLoadingCellRenderer';
import type { ComponentType, UserCompDetails } from '../../interfaces/iUserCompDetails';
import type { ICellRendererComp, ICellRendererParams } from '../../rendering/cellRenderers/iCellRenderer';
import type {
    IBuiltInTooltipComp,
    IBuiltInTooltipParams,
    ITooltipComp,
    ITooltipParams,
} from '../../tooltip/tooltipComponent';
import type { UserComponentFactory } from './userComponentFactory';

const DateComponent: ComponentType<IDateComp> = {
    name: 'dateComponent',
    mandatoryMethods: ['getDate', 'setDate'],
    optionalMethods: ['afterGuiAttached', 'setInputPlaceholder', 'setInputAriaLabel', 'setDisabled', 'refresh'],
};

const DragAndDropImageComponent: ComponentType<IDragAndDropImageComponent> = {
    name: 'dragAndDropImageComponent',
    mandatoryMethods: ['setIcon', 'setLabel'],
    requiresBlockWrapper: true,
};

const HeaderComponent: ComponentType = { name: 'headerComponent', optionalMethods: ['refresh'] };

const InnerHeaderComponent: ComponentType = { name: 'innerHeaderComponent', optionalMethods: ['refresh'] };
const InnerHeaderGroupComponent: ComponentType = { name: 'innerHeaderGroupComponent', optionalMethods: ['refresh'] };

const HeaderGroupComponent: ComponentType = { name: 'headerGroupComponent', optionalMethods: ['refresh'] };

const InnerCellRendererComponent: ComponentType = {
    name: 'innerRenderer',
    supportsJsFunction: true,
    optionalMethods: ['afterGuiAttached'],
};

const CellRendererComponent: ComponentType = {
    name: 'cellRenderer',
    optionalMethods: ['refresh', 'afterGuiAttached'],
    supportsJsFunction: true,
};

const CellPrefixRendererComponent: ComponentType = {
    name: 'cellPrefixRenderer',
    optionalMethods: ['refresh'],
    supportsJsFunction: true,
};

const EditorRendererComponent: ComponentType = {
    name: 'cellRenderer',
    optionalMethods: ['refresh', 'afterGuiAttached'],
    supportsJsFunction: true,
};

const LoadingCellRendererComponent: ComponentType = { name: 'loadingCellRenderer', supportsJsFunction: true };

const CellEditorComponent: ComponentType<ICellEditorComp> = {
    name: 'cellEditor',
    mandatoryMethods: ['getValue'],
    optionalMethods: [
        'isPopup',
        'isCancelBeforeStart',
        'isCancelAfterEnd',
        'getPopupPosition',
        'focusIn',
        'focusOut',
        'afterGuiAttached',
        'refresh',
        'getValidationErrors',
        'getValidationElement',
    ],
};

const TooltipComponent: ComponentType = { name: 'tooltipComponent', requiresBlockWrapper: true };
const BuiltInTooltipComponent: ComponentType = { name: 'builtInTooltipComponent', requiresBlockWrapper: true };

const FilterComponent: ComponentType<IFilterComp & IFloatingFilterParent> = {
    name: 'filter',
    mandatoryMethods: ['isFilterActive', 'doesFilterPass', 'getModel', 'setModel'],
    optionalMethods: [
        'afterGuiAttached',
        'afterGuiDetached',
        'onNewRowsLoaded',
        'getModelAsString',
        'onFloatingFilterChanged',
        'onAnyFilterChanged',
        'refresh',
    ],
};

const FloatingFilterComponent: ComponentType<IFloatingFilterComp> = {
    name: 'floatingFilterComponent',
    mandatoryMethods: ['onParentModelChanged'],
    optionalMethods: ['afterGuiAttached', 'refresh'],
};

const FullWidth: ComponentType = {
    name: 'fullWidthCellRenderer',
    optionalMethods: ['refresh', 'afterGuiAttached'],
    supportsJsFunction: true,
};

const FullWidthLoading: ComponentType = { name: 'loadingCellRenderer', supportsJsFunction: true };

const FullWidthGroup: ComponentType = {
    name: 'groupRowRenderer',
    optionalMethods: ['afterGuiAttached'],
    supportsJsFunction: true,
};

const FullWidthDetail: ComponentType = {
    name: 'detailCellRenderer',
    optionalMethods: ['refresh'],
    supportsJsFunction: true,
};

export function _getDragAndDropImageCompDetails(
    userCompFactory: UserComponentFactory,
    params: IDragAndDropImageParams
): UserCompDetails<IDragAndDropImageComponent> | undefined {
    return userCompFactory.getCompDetailsFromGridOptions(DragAndDropImageComponent, 'agDragAndDropImage', params, true);
}

/** @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export function _getInnerCellRendererDetails<TDefinition = any>(
    userCompFactory: UserComponentFactory,
    def: TDefinition,
    params: ICellRendererParams
): UserCompDetails<ICellRendererComp> | undefined {
    return userCompFactory.getCompDetails(def, InnerCellRendererComponent, undefined, params);
}

export function _getHeaderCompDetails(
    userCompFactory: UserComponentFactory,
    colDef: ColDef,
    params: IHeaderParams
): UserCompDetails<IHeaderComp> | undefined {
    return userCompFactory.getCompDetails(colDef, HeaderComponent, 'agColumnHeader', params);
}

export function _getInnerHeaderCompDetails(
    userCompFactory: UserComponentFactory,
    headerCompParams: IHeaderParams,
    params: IHeaderParams
): UserCompDetails<IInnerHeaderComponent> | undefined {
    return userCompFactory.getCompDetails(headerCompParams, InnerHeaderComponent, undefined, params);
}

export function _getHeaderGroupCompDetails(
    userCompFactory: UserComponentFactory,
    params: IHeaderGroupParams
): UserCompDetails<IHeaderGroupComp> | undefined {
    const colGroupDef = params.columnGroup.getColGroupDef()!;
    return userCompFactory.getCompDetails(colGroupDef, HeaderGroupComponent, 'agColumnGroupHeader', params);
}

export function _getInnerHeaderGroupCompDetails(
    userCompFactory: UserComponentFactory,
    headerGroupCompParams: IHeaderGroupParams,
    params: IHeaderGroupParams
): UserCompDetails<IInnerHeaderGroupComponent> | undefined {
    return userCompFactory.getCompDetails(headerGroupCompParams, InnerHeaderGroupComponent, undefined, params);
}
// this one is unusual, as it can be LoadingCellRenderer, DetailCellRenderer, FullWidthCellRenderer or GroupRowRenderer.
// so we have to pass the type in.

export function _getFullWidthCellRendererDetails(
    userCompFactory: UserComponentFactory,
    params: ICellRendererParams
): UserCompDetails<ICellRendererComp> | undefined {
    return userCompFactory.getCompDetailsFromGridOptions(FullWidth, undefined, params, true);
}

export function _getFullWidthLoadingCellRendererDetails(
    userCompFactory: UserComponentFactory,
    params: ICellRendererParams
): UserCompDetails<ILoadingCellRendererComp> | undefined {
    return userCompFactory.getCompDetailsFromGridOptions(FullWidthLoading, 'agLoadingCellRenderer', params, true);
}

export function _getFullWidthGroupCellRendererDetails(
    userCompFactory: UserComponentFactory,
    params: ICellRendererParams
): UserCompDetails<ICellRendererComp> | undefined {
    return userCompFactory.getCompDetailsFromGridOptions(FullWidthGroup, 'agGroupRowRenderer', params, true);
}

export function _getFullWidthDetailCellRendererDetails(
    userCompFactory: UserComponentFactory,
    params: ICellRendererParams
): UserCompDetails<ICellRendererComp> | undefined {
    return userCompFactory.getCompDetailsFromGridOptions(FullWidthDetail, 'agDetailCellRenderer', params, true);
}
// CELL RENDERER

/** @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export function _getCellRendererDetails<
    TDefinition = ColDef,
    TParams extends AgGridCommon<any, any> = ICellRendererParams,
>(
    userCompFactory: UserComponentFactory,
    def: TDefinition,
    params: TParams
): UserCompDetails<ICellRendererComp> | undefined {
    return userCompFactory.getCompDetails(def, CellRendererComponent, undefined, params);
}

export function _getCellPrefixRendererDetails(
    userCompFactory: UserComponentFactory,
    def: ColDef,
    params: ICellRendererParams
): UserCompDetails<ICellRendererComp> | undefined {
    return userCompFactory.getCompDetails(def, CellPrefixRendererComponent, undefined, params);
}

/** @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export function _getEditorRendererDetails<TDefinition, TEditorParams extends AgGridCommon<any, any>>(
    userCompFactory: UserComponentFactory,
    def: TDefinition,
    params: TEditorParams
): UserCompDetails | undefined {
    return userCompFactory.getCompDetails<TDefinition, ICellRendererComp>(
        def,
        EditorRendererComponent,
        undefined,
        params
    );
}

export function _getLoadingCellRendererDetails(
    userCompFactory: UserComponentFactory,
    def: ColDef,
    params: ICellRendererParams
): UserCompDetails<ILoadingCellRendererComp> | undefined {
    return userCompFactory.getCompDetails(def, LoadingCellRendererComponent, 'agSkeletonCellRenderer', params, true);
}
// CELL EDITOR

export function _getCellEditorDetails(
    userCompFactory: UserComponentFactory,
    def: ColDef,
    params: ICellEditorParams
): UserCompDetails<ICellEditorComp> | undefined {
    return userCompFactory.getCompDetails(def, CellEditorComponent, 'agCellEditor', params, true);
}
// FILTER

/**
 * @param defaultFilter provided filters only
 * @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time.
 */
export function _getFilterDetails<TFilter extends SharedFilterUi & IComponent<SharedFilterParams> = IFilterComp>(
    userCompFactory: UserComponentFactory,
    def: IFilterDef,
    params: SharedFilterParams,
    defaultFilter: string
): UserCompDetails<TFilter> | undefined {
    const filter = def.filter;
    if (isColumnFilterComp(filter)) {
        def = {
            filter: filter.component,
            filterParams: def.filterParams,
        };
    }
    return userCompFactory.getCompDetails(def, FilterComponent, defaultFilter, params, true);
}

export function _getDateCompDetails(
    userCompFactory: UserComponentFactory,
    def: ColDef,
    params: IDateParams
): UserCompDetails<IDateComp> | undefined {
    return userCompFactory.getCompDetails(def, DateComponent, 'agDateInput', params, true);
}

export function _getTooltipCompDetails(
    userCompFactory: UserComponentFactory,
    params: ITooltipParams,
    def?: ColDef | ColGroupDef
): UserCompDetails<ITooltipComp> | undefined {
    return userCompFactory.getCompDetails(def ?? {}, TooltipComponent, 'agTooltipComponent', params, true);
}

export function _getBuiltInTooltipCompDetails(
    userCompFactory: UserComponentFactory,
    params: IBuiltInTooltipParams
): UserCompDetails<IBuiltInTooltipComp> | undefined {
    return userCompFactory.getCompDetailsFromGridOptions(
        BuiltInTooltipComponent,
        'agBuiltInTooltipComponent',
        params,
        true
    );
}

/**
 * @param defaultFloatingFilter provided floating filters only
 * @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time.
 */
export function _getFloatingFilterCompDetails(
    beans: BeanCollection,
    def: IFilterDef,
    params: IFloatingFilterParams<any>,
    defaultFloatingFilter: string
): UserCompDetails<IFloatingFilterComp> | undefined {
    if (_isAuthorFloatingFilter(beans, def.floatingFilterComponent)) {
        _warnLegacyFilterMode(beans, 344);
    }
    return beans.userCompFactory.getCompDetails(def, FloatingFilterComponent, defaultFloatingFilter, params);
}

/** @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export function _mergeFilterParamsWithApplicationProvidedParams(
    userCompFactory: UserComponentFactory,
    defObject: IFilterDef,
    paramsFromGrid: IFilterParams
): IFilterParams {
    return userCompFactory.mergeParams(defObject, FilterComponent, paramsFromGrid);
}
