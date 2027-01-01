import type {
    BeanCollection,
    Column,
    ColumnSelectionPanelSource,
    ComponentType,
    IColumnSelectionLabelRendererComp,
    IColumnSelectionLabelRendererParams,
    IColumnSelectionPanelParams,
    ProvidedColumnGroup,
} from 'ag-grid-community';
import { InnerComponentFeature, _addGridCommonParams } from 'ag-grid-community';

const ColumnLabelRendererComponent: ComponentType<IColumnSelectionLabelRendererComp> = {
    name: 'columnLabelRenderer',
    optionalMethods: ['refresh'],
    supportsJsFunction: true,
};

export type ColumnSelectionLabelRendererFeature = InnerComponentFeature<
    IColumnSelectionLabelRendererParams,
    IColumnSelectionLabelRendererComp
>;

export function isColumnSelectionLabelRendererEnabled(definition: IColumnSelectionPanelParams): boolean {
    return definition.columnLabelRenderer != null || definition.columnLabelRendererSelector != null;
}

/** The `columnLabelRenderer` in a column selection panel item, which shows the display name until it is ready. */
export function createColumnSelectionLabelRendererFeature(
    beans: BeanCollection,
    eLabel: HTMLElement,
    definition: IColumnSelectionPanelParams,
    source: ColumnSelectionPanelSource,
    column: Column | null,
    columnGroup: ProvidedColumnGroup | null,
    getDisplayName: () => string | null
): ColumnSelectionLabelRendererFeature {
    const { gos, userCompFactory } = beans;
    const renderDisplayName = () => {
        eLabel.textContent = getDisplayName() ?? '';
    };
    return new InnerComponentFeature(eLabel, {
        getDetails: () =>
            userCompFactory.getCompDetails<IColumnSelectionPanelParams, IColumnSelectionLabelRendererComp>(
                definition,
                ColumnLabelRendererComponent,
                undefined,
                _addGridCommonParams(gos, { displayName: getDisplayName(), column, columnGroup, source })
            ),
        renderFallback: renderDisplayName,
        renderWhileLoading: renderDisplayName,
    });
}
