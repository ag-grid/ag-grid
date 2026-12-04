import { _defaultComparator } from 'ag-stack';

import { _csrmFirstLeaf } from '../clientSideRowModel/clientSideRowModelUtils';
import type { NamedBean } from '../context/bean';
import { BeanStub } from '../context/beanStub';
import type { BeanCollection } from '../context/context';
import type { AgColumn } from '../entities/agColumn';
import type { SortComparatorFn } from '../entities/colDef';
import type { RowNode } from '../entities/rowNode';
import { _isClientSideRowModel, _isGroupUseEntireRow } from '../gridOptionsUtils';
import type { IFormulaService } from '../interfaces/formulas';
import type { SortOption } from '../interfaces/iSortOption';
import type { GridOptionReactions, ReactionSlot } from '../reactions';
import type { ValueService } from '../valueService/valueService';

/** The options {@link RowNodeSorter.applyOptions} follows, applied by the column model's options pass. */
const ROW_NODE_SORTER_OPTION_REACTIONS = {
    groupCoupling: ['treeData', 'autoGroupColumnDef'],
} satisfies GridOptionReactions;

// this logic is used by both SSRM and CSRM

/** @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export class RowNodeSorter extends BeanStub implements NamedBean {
    beanName = 'rowNodeSorter' as const;

    public optionReactions: ReactionSlot<typeof ROW_NODE_SORTER_OPTION_REACTIONS>;

    /** Whether sorting a row group column sorts its groups: no `treeData` and no `autoGroupColumnDef.comparator`. */
    public sortingCoupledToGroup = false;
    /** Pivot mode with pivot columns, as the column model last assembled them; read per group row comparison. */
    public pivotActive = false;

    private firstLeaf: (row: RowNode) => RowNode | undefined;

    private formula: IFormulaService | undefined;
    private valueSvc: ValueService;

    public postConstruct(): void {
        this.firstLeaf = _isClientSideRowModel(this.gos) ? _csrmFirstLeaf : defaultGetLeaf;
        this.applyOptions();
    }

    /** Follows an options change: {@link sortingCoupledToGroup} reads `treeData` and `autoGroupColumnDef`. */
    public applyOptions(): void {
        const gos = this.gos;
        this.sortingCoupledToGroup = !gos.get('autoGroupColumnDef')?.comparator && !gos.get('treeData');
    }

    public wireBeans(beans: BeanCollection): void {
        this.optionReactions = beans.syncSvc.reactions.add(ROW_NODE_SORTER_OPTION_REACTIONS, ['columns']);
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
        const coupled = this.sortingCoupledToGroup;
        for (let i = 0, len = sortOptions.length; i < len; ++i) {
            const sortOption = sortOptions[i];
            const column = sortOption.column as AgColumn;
            const descending = sortOption.descending;
            const valueA = this.getValue(nodeA, column, coupled);
            const valueB = this.getValue(nodeB, column, coupled);

            const comparator = sortOption.colComparator ?? (nodeA.group ? undefined : sortOption.leafComparator);
            let result: number;
            if (sortOption.checksValues) {
                result = this.compareCheckingValues(sortOption, comparator, nodeA, nodeB, valueA, valueB);
            } else if (comparator) {
                result = comparator(valueA, valueB, nodeA, nodeB, descending);
            } else {
                result = compareWithDefault(sortOption, valueA, valueB);
            }

            // user comparators can return NaN for unhandled undefined values; NaN is falsy → treated as equal.
            if (result) {
                return descending ? -result : result;
            }
        }

        return 0;
    }

    /** `compareRowNodes` for an option placing missing values or formula errors; signed as the comparators are. */
    private compareCheckingValues(
        sortOption: SortOption,
        comparator: SortComparatorFn | undefined,
        nodeA: RowNode,
        nodeB: RowNode,
        valueA: any,
        valueB: any
    ): number {
        const missingValues = nodeA.group ? sortOption.missingValues : sortOption.leafMissingValues;
        if (missingValues !== 0) {
            const numberA = unwrapAggResult(valueA);
            const numberB = unwrapAggResult(valueB);
            const missingA = numberA == null;
            const missingB = numberB == null;
            if (missingA || missingB) {
                // placed the same way in both directions, so signed against the descending flip
                const placed = missingA ? missingValues : -missingValues;
                const signed = sortOption.descending ? -placed : placed;
                return missingA === missingB ? 0 : signed;
            }
            if (!comparator) {
                valueA = numberA;
                valueB = numberB;
            }
        }
        if (comparator) {
            return comparator(valueA, valueB, nodeA, nodeB, sortOption.descending);
        }
        if (sortOption.formulaErrors) {
            const formula = this.formula;
            const column = sortOption.column as AgColumn;
            // sort like `NaN`: equal to each other, after all other values ascending
            if (formula?.isFormulaErrorValue(column, nodeA, valueA)) {
                valueA = Number.NaN;
            }
            if (formula?.isFormulaErrorValue(column, nodeB, valueB)) {
                valueB = Number.NaN;
            }
        }
        return compareWithDefault(sortOption, valueA, valueB);
    }

    private getValue(node: RowNode, column: AgColumn, coupled: boolean): any {
        if (coupled) {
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

/** The grid's default comparator, for the option's sort type and string comparator. */
const compareWithDefault = (sortOption: SortOption, valueA: any, valueB: any): number => {
    const stringComparator = sortOption.stringComparator;
    return sortOption.absolute
        ? _defaultComparator(absoluteValueTransformer(valueA), absoluteValueTransformer(valueB), stringComparator)
        : _defaultComparator(valueA, valueB, stringComparator);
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
