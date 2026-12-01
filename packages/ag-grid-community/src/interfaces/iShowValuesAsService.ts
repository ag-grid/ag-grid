import type { LocaleTextFunc } from 'ag-stack';

import type { ColumnState, ColumnStateParams } from '../columns/columnStateUtils';
import type { AgColumn } from '../entities/agColumn';
import type { ColDef } from '../entities/colDef';
import type {
    ShowValuesAs,
    ShowValuesAsResult,
    ShowValuesAsStateValue,
    ShowValuesAsType,
} from '../entities/colDef-showValuesAs';
import type { ColumnEventType } from '../events';
import type { ColsStatePass } from './iColsService';
import type { ColumnIndicatorIcon } from './iColumnIndicatorIcon';
import type { IRowNode } from './iRowNode';
import type { MenuItemDef } from './menuItem';

/** @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export interface IShowValuesAsService {
    /** Pre-computes `column.showValuesAs` from the colDef (called on column create / colDef change). `applyInitial`
     *  is true only at creation — `initialShowValuesAs` is create-only and must not be re-imposed on later changes. */
    resolveColumn(column: AgColumn, applyInitial: boolean): void;
    /** The colDef-declared selection (mode name or object form) for column state; `null` when disabled or none. */
    colDefSelection(colDef: ColDef): ShowValuesAsStateValue;
    /** Serialises a column's active mode for column state (mode name, or `{ type, params, precision }` when those
     *  must be preserved); `null` when there is no mode. */
    toColState(column: AgColumn): ShowValuesAsStateValue;
    /** Whether the column's mode is currently applying (not dormant in the current view). */
    isApplying(column: AgColumn): boolean;
    /** The indicator icon shown after the column name. */
    readonly indicatorIcon: ColumnIndicatorIcon;
    /** Transforms a column's raw value at a node into the value to display, or `null` for a blank cell. Call only when {@link isApplying} is true. */
    transform(column: AgColumn, rowNode: IRowNode, rawValue: any): ShowValuesAsResult | null;
    /** Formats a transformed value with the mode's formatter. `notApplicable` (the mode is selected but dormant in
     *  the current view) is passed through so built-in formatters can return `#N/A`. */
    formatValue(
        column: AgColumn,
        rowNode: IRowNode | null,
        transformedValue: any,
        rawValue: any,
        notApplicable: boolean
    ): string | null;
    /** Applies the `showValuesAs` column state (used by `applyColumnState`); `valuePass`: the value role's record of
     *  the same pass, for a mode that makes the column a value column. */
    syncColState(
        column: AgColumn,
        stateItem: ColumnState | null,
        defaultState: ColumnStateParams | undefined,
        source: ColumnEventType,
        valuePass: ColsStatePass
    ): void;
    /** The active mode's localised label while it is applying (for the header indicator / screen-reader aria); `null` when none or dormant. */
    getActiveModeLabel(column: AgColumn): string | null;
    /** Tooltip (`"<label>: <description>"`) for the active mode — shared by the column menu and header indicator; `null` when none. */
    getActiveModeTooltip(column: AgColumn): string | null;
    /** Whether to offer the "Show Values As" column-menu submenu. Off by default; `enableShowValuesAs: true` enables
     *  it (on `defaultColDef` it still requires the column to be a value or numeric column; set directly on a column it
     *  forces any type). `false` hides it. The transform / header indicator are independent of this gate. */
    isMenuEligible(column: AgColumn): boolean;
    /** Builds the "Show Values As" submenu items (None + selectable modes, active one checked). `overrides`
     *  replaces the live selection read and write, e.g. with a draft that is applied later. */
    getMenuItems(
        column: AgColumn,
        localeTextFunc: LocaleTextFunc,
        overrides?: ShowValuesAsMenuOverrides
    ): MenuItemDef[];
    /** Sets the active mode at runtime (column menu). A redraw only, unless the mode needs an aggregated total
     *  on a not-yet-aggregated column, in which case the column is promoted to a value column (re-aggregates once). */
    setColumnShowValuesAs(column: AgColumn, selection: ShowValuesAsType | ShowValuesAs | null): void;
}

/** @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export interface ShowValuesAsMenuOverrides {
    getSelection(): ShowValuesAs | null;
    apply(selection: ShowValuesAsType | ShowValuesAs | null): void;
}
