import { _defaultComparator } from 'ag-stack';

import { _csrmFirstLeaf } from '../clientSideRowModel/clientSideRowModelUtils';
import type { ColumnModel } from '../columns/columnModel';
import type { NamedBean } from '../context/bean';
import { BeanStub } from '../context/beanStub';
import type { BeanCollection } from '../context/context';
import type { AgColumn } from '../entities/agColumn';
import type { RowNode } from '../entities/rowNode';
import { _isClientSideRowModel, _isGroupUseEntireRow } from '../gridOptionsUtils';
import type { IFormulaService } from '../interfaces/formulas';
import type { SortOption } from '../interfaces/iSortOption';
import type { ValueService } from '../valueService/valueService';

// this logic is used by both SSRM and CSRM

/** @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export class RowNodeSorter extends BeanStub implements NamedBean {
    beanName = 'rowNodeSorter' as const;

    private pivotActive: boolean = false;
    private firstLeaf: (row: RowNode) => RowNode | undefined;

    private colModel: ColumnModel;
    private formula: IFormulaService | undefined;
    private valueSvc: ValueService;

    public postConstruct(): void {
        this.firstLeaf = _isClientSideRowModel(this.gos) ? _csrmFirstLeaf : defaultGetLeaf;

        const updatePivotModeState = () => {
            this.pivotActive = this.colModel.isPivotActive();
        };

        this.addManagedEventListeners({
            columnPivotModeChanged: updatePivotModeState,
            columnPivotChanged: updatePivotModeState,
        });

        updatePivotModeState();
    }

    public wireBeans(beans: BeanCollection): void {
        this.colModel = beans.colModel;
        this.formula = beans.formula;
        this.valueSvc = beans.valueSvc;
    }

    public doFullSortInPlace(rowNodes: RowNode[], sortOptions: SortOption[]): RowNode[] {
        // This relies on stable sorting, present since ECMAScript 2019 - all browser within AG Grid's support matrix
        return rowNodes.sort((a, b) => this.compareRowNodes(sortOptions, a, b));
    }

    public compareRowNodes(sortOptions: SortOption[], nodeA: RowNode, nodeB: RowNode): number {
        // Iterate columns, return the first that doesn't match. Comparators are resolved up front
        // (see _resolveSortOptions): a col comparator applies to every row; a row-group display col falls back
        // to its primary column's comparator for leaf rows only; otherwise the grid's default comparator is used.
        for (let i = 0, len = sortOptions.length; i < len; ++i) {
            const sortOption = sortOptions[i];
            const column = sortOption.column as AgColumn;
            const descending = sortOption.descending;
            const coupledToGroup = sortOption.coupledToGroup;
            let valueA = this.getValue(nodeA, column, coupledToGroup);
            let valueB = this.getValue(nodeB, column, coupledToGroup);

            const group = nodeA.group;
            const comparator = sortOption.colComparator ?? (group ? undefined : sortOption.leafComparator);
            const missingValues = group ? sortOption.missingValues : sortOption.leafMissingValues;
            if (missingValues) {
                if (!comparator) {
                    // unwrapped once here, so neither the check below nor the default comparator unwraps again
                    valueA = unwrapAggResult(valueA);
                    valueB = unwrapAggResult(valueB);
                }
                // Placed the same way in both directions, so not reversed for descending.
                const missingResult = compareMissingValues(valueA, valueB, missingValues);
                if (missingResult !== undefined) {
                    if (missingResult) {
                        return missingResult;
                    }
                    continue;
                }
            }

            const result = comparator
                ? comparator(valueA, valueB, nodeA, nodeB, descending)
                : this.compareWithDefault(sortOption, nodeA, nodeB, valueA, valueB);

            // user comparators can return NaN for unhandled undefined values; NaN is falsy → treated as equal.
            if (result) {
                return descending ? -result : result;
            }
        }

        return 0;
    }

    /** Compares the values with the grid's default comparator, for the option's sort type and string comparator. */
    private compareWithDefault(
        sortOption: SortOption,
        nodeA: RowNode,
        nodeB: RowNode,
        valueA: any,
        valueB: any
    ): number {
        const { formulaErrors, absolute, stringComparator } = sortOption;
        if (formulaErrors) {
            const column = sortOption.column as AgColumn;
            valueA = this.formulaErrorToNaN(column, nodeA, valueA);
            valueB = this.formulaErrorToNaN(column, nodeB, valueB);
        }
        if (absolute) {
            return _defaultComparator(
                absoluteValueTransformer(valueA),
                absoluteValueTransformer(valueB),
                stringComparator
            );
        }
        return _defaultComparator(valueA, valueB, stringComparator);
    }

    /** Formula error values (e.g. `#REF!`) sort like `NaN`: equal to each other, after all other values ascending. */
    private formulaErrorToNaN(column: AgColumn, node: RowNode, value: any): any {
        return this.formula?.isFormulaErrorValue(column, node, value) ? Number.NaN : value;
    }

    private getValue(node: RowNode, column: AgColumn, coupledToGroup: boolean): any {
        if (coupledToGroup) {
            if (node.rowGroupColumn === column) {
                return this.getGroupDataValue(node, column);
            }

            if (node.group && column.showRowGroup) {
                return undefined;
            }
        }

        const value = this.valueSvc.getValueFromData(column, node);
        if (column.allowFormula) {
            const formula = this.formula;
            if (formula?.isFormula(value)) {
                return formula.resolveValue(column, node);
            }
        }
        return value;
    }

    private getGroupDataValue(node: RowNode, column: AgColumn): any {
        const displayCol = column.showRowGroupCol;
        if (displayCol && !_isGroupUseEntireRow(this.gos, this.pivotActive)) {
            return node.groupData?.[displayCol.colId];
        }
        // no column shows the group, so no groupData holds its value: its first leaf's (no formulas on row group cols)
        const leafChild = this.firstLeaf(node);
        return leafChild && this.valueSvc.getValueFromData(column, leafChild);
    }
}

/**
 * _csrmFirstLeaf gets the first lead child of the row node for CSRM,
 * it uses sourceRowIndex to identify if the row comes from row data or transaction or not.
 * Groups and filler nodes have negative sourceRowIndex.
 *
 * For SSRM and other view model however we don't have any other way to identify
 * if the row comes from data or not, so we simply check if data exists on the node.
 */
const defaultGetLeaf = (row: RowNode): RowNode | undefined => {
    if (row.data) {
        return row;
    }
    let childrenAfterGroup = row.childrenAfterGroup;
    while (childrenAfterGroup?.length) {
        const node = childrenAfterGroup[0];
        if (node.data) {
            return node;
        }
        childrenAfterGroup = node.childrenAfterGroup;
    }
};

/** The number value of an aggregation result (e.g. `avg`), as the default comparator compares it; other values as they are. */
const unwrapAggResult = (value: any): any =>
    typeof value === 'object' && value !== null && typeof value.toNumber === 'function' ? value.toNumber() : value;

/** `null`, `undefined`, or an aggregation result (e.g. an empty `avg`) whose number value is missing. */
const isMissingValue = (value: any): boolean => unwrapAggResult(value) == null;

/**
 * Places missing values first (`missingValues` is `-1`) or last (`1`), whatever the sort direction. Missing values
 * are equal to each other, so they keep their original order. Returns `undefined` when neither value is missing, so
 * the values are compared as usual.
 */
const compareMissingValues = (valueA: any, valueB: any, missingValues: number): number | undefined => {
    const missingB = isMissingValue(valueB);
    if (isMissingValue(valueA)) {
        return missingB ? 0 : missingValues;
    }
    return missingB ? -missingValues : undefined;
};

const absoluteValueTransformer = (value: any): number | bigint | null => {
    if (!value) {
        return value;
    }
    if (typeof value === 'bigint') {
        return value < 0n ? -value : value;
    }
    const numberValue = Number(value);
    return Number.isNaN(numberValue) ? value : Math.abs(numberValue);
};
