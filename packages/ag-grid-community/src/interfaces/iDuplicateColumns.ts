import type { Bean } from '../context/bean';
import type { AgColumn } from '../entities/agColumn';
import type { ColumnEventType } from '../events';
import type { ReactionSlot } from '../reactions';
import type { ColumnIndicatorIcon } from './iColumnIndicatorIcon';

/** Copies of columns the user made with Duplicate Column, one kind of the columns users create at runtime.
 *  @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export interface IDuplicateColumnsService extends Bean {
    /** Fires when a grid option redefining the copies changes. */
    readonly optionReactions: ReactionSlot;
    /** The marker before a copy's header name, with a tooltip naming the column it copies. */
    readonly indicatorIcon: ColumnIndicatorIcon;
    /** After its options fired: whether the columns are built again for them. */
    applyOptions(): boolean;
    /** The column the user duplicates from `column`'s menu: itself, or a pivot result column's value column; `null`
     *  when the grid UI offers no duplicate. */
    getDuplicateSource(column: AgColumn): AgColumn | null;
    /** Adds a copy of `column`'s duplicate source right of it, with its current state, and scrolls the copy into view
     *  when shown: itself, or for a pivot result column its column under the same pivot keys. */
    duplicateColumn(column: AgColumn, source: ColumnEventType): void;
    /** A copy of the live `column` outside the grid, with a colId of its own, for a deferred Columns Tool Panel to show
     *  until Apply makes it with {@link applyStagedCopy}; `null` when none can be made. */
    createStagedCopy(column: AgColumn): AgColumn | null;
    /** Adds the copy of the primary `column` a deferred Columns Tool Panel staged as `colId`, right of it, with its
     *  current state, leaving the scroll to the Apply; returns the copy, `undefined` when none is made. */
    applyStagedCopy(column: AgColumn, source: ColumnEventType, colId: string): AgColumn | undefined;
    /** Takes the duplicate `column` out of the grid and grid state; its colId stays retired for the grid's lifetime. */
    removeDuplicate(column: AgColumn, source: ColumnEventType): void;
}
