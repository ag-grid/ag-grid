import type {
    AgColumn,
    GroupValueResult,
    IRowNode,
    IShowRowGroupColsValueService,
    NamedBean,
    RowNode,
} from 'ag-grid-community';
import { BeanStub, _getExportDateText } from 'ag-grid-community';

/**
 * Containers helper functions specific to row group col values.
 */
export class ShowRowGroupColValueService extends BeanStub implements NamedBean, IShowRowGroupColsValueService {
    beanName = 'showRowGroupColValueSvc' as const;

    /**
     * Get the value for display in the group column. Also returns the displayedNode from which the value was
     * taken in cases of groupHideOpenParents and showOpenedGroup.
     *
     * Always uses 'data' mode because group column values represent structural position in the row hierarchy.
     * The actual grouping (via getKeyForNode) uses committed data, so the display should match - showing
     * a different group value while the row is still in its original group would be misleading.
     */
    public getGroupValue(
        node: IRowNode,
        column: AgColumn | undefined,
        ignoreAggData: boolean
    ): GroupValueResult | null {
        // full width row
        if (!column) {
            if (!node.group) {
                return null;
            }
            return { displayedNode: node, value: (node as RowNode).groupValue };
        }

        const valueSvc = this.beans.valueSvc;
        const rowGroupColId = column.showRowGroup;
        if (!rowGroupColId) {
            return null;
        }

        // grand total row cannot have value in group column
        if (node.level === -1 && node.footer) {
            return { displayedNode: node, value: null };
        }

        if (typeof rowGroupColId === 'string') {
            if (column.isAboveShowRowGroupSource(node.level)) {
                return null;
            }

            // groupHideOpenParents > cell value > showOpenedGroup
            const hideOpenParentsNode = this.getDisplayedNode(node, column, true);
            if (hideOpenParentsNode) {
                return {
                    displayedNode: hideOpenParentsNode,
                    value: valueSvc.getValueFromData(column, hideOpenParentsNode, ignoreAggData),
                };
            }
        }

        // cell value > showOpenedGroup
        const value = valueSvc.getValueFromData(column, node, ignoreAggData);
        if (value == null) {
            // showOpenedGroup
            const displayedNode = this.getDisplayedNode(node, column);
            if (displayedNode) {
                return {
                    displayedNode,
                    value: valueSvc.getValueFromData(column, displayedNode, ignoreAggData),
                };
            }
        }

        return { displayedNode: node, value };
    }

    /**
     * Formats a group col value, and prefixes it with the "Total" prefix if applicable
     */
    public formatAndPrefixGroupColValue(
        groupValue: { displayedNode: IRowNode; value: any },
        column?: AgColumn,
        exporting: boolean = false
    ): string | null {
        const formattedValue = this.formatGroupColValue(groupValue, column, exporting);

        const { value, displayedNode } = groupValue;
        const footerSvc = this.beans.footerSvc;
        if (footerSvc?.doesCellShowTotalPrefix(displayedNode, column)) {
            const totalText =
                exporting && formattedValue == null && value instanceof Date
                    ? _getExportDateText(this.beans.dataTypeSvc, value, displayedNode.rowGroupColumn as AgColumn)
                    : formattedValue;
            const footerValue = footerSvc.applyTotalPrefix(value, totalText, displayedNode, column as AgColumn);
            return footerValue;
        }

        // grand total row, non-first group column cells should be empty and not formatted.
        if (displayedNode.footer && displayedNode.level === -1) {
            return null;
        }

        return formattedValue;
    }

    /**
     * Formats the group col value using the underlying column's value formatter
     */
    private formatGroupColValue(
        groupValue: { displayedNode: IRowNode; value: any },
        column?: AgColumn,
        exporting: boolean = false
    ): string | null {
        const valueSvc = this.beans.valueSvc;
        const { displayedNode, value } = groupValue;

        const groupedCol = displayedNode.rowGroupColumn as AgColumn;
        const isFullWidthGroup = displayedNode.group && !column;
        const isShowingGroupCell = groupedCol && (isFullWidthGroup || column?.isRowGroupDisplayed(groupedCol.colId));
        // for grouped cells; try to use the underlying col formatter
        if (isShowingGroupCell) {
            // if exporting, check if we should use the value formatter for export
            if (exporting && groupedCol.colDef.useValueFormatterForExport === false) {
                return null;
            }

            // A cell formatter has no say over the group heading, and `refData` answers '' for the missing key.
            const formattedValue = valueSvc.formatValue(groupedCol, displayedNode, value);
            if (displayedNode.key === '' && !formattedValue) {
                const localeTextFunc = this.getLocaleTextFunc();
                return localeTextFunc('blanks', '(Blanks)');
            }

            return formattedValue;
        }

        // if no column (full width row) and not full width group, return null
        // if this is not a leaf cell in group col, don't format using auto col formatter
        if (!column || displayedNode.group) {
            return null;
        }

        // if exporting, check if we should use the value formatter for export
        if (exporting && column.colDef.useValueFormatterForExport === false) {
            return null;
        }

        return valueSvc.formatValue(column, displayedNode, value);
    }

    /**
     * Checks if the node has a value to inherit from the parent node for display in the given column
     *
     * This is used when [groupHideOpenParents] or [showOpenedGroup] are enabled
     *
     * @param node node to check for preferential nodes to display
     * @param column column to get the displayed node for
     * @returns a parent node of node to display the value from, or undefined if no value will be inherited
     */
    public getDisplayedNode(node: IRowNode, column: AgColumn, onlyHideOpenParents = false): IRowNode | undefined {
        const gos = this.gos;
        const isGroupHideOpenParents = gos.get('groupHideOpenParents');
        const isShowOpenedGroupValue = gos.get('showOpenedGroup') && !onlyHideOpenParents;

        // don't traverse tree if neither starts enabled
        if (!isGroupHideOpenParents && !isShowOpenedGroupValue) {
            return undefined;
        }

        const showRowGroup = column.showRowGroup;
        // single auto col can only showOpenedGroup for leaf rows
        if (showRowGroup === true) {
            if (node.group) {
                return undefined;
            }
            return node.parent ?? undefined;
        }

        // a column naming no grouped column shows no opened group
        const sourceColId = column.showRowGroupSource?.colId;
        if (sourceColId === undefined) {
            return undefined;
        }
        let pointer: RowNode | null = node as RowNode;
        while (pointer && pointer.rowGroupColumn?.colId !== sourceColId) {
            const isFirstChild = pointer === pointer.parent?.getFirstChild();
            if (!isShowOpenedGroupValue && !isFirstChild) {
                // if not first child and not showOpenedGroup then groupHideOpenParents doesn't
                // display the parent value
                return undefined;
            }
            pointer = pointer.parent;
        }

        if (pointer === node) {
            return undefined;
        }

        return pointer ?? undefined;
    }
}
