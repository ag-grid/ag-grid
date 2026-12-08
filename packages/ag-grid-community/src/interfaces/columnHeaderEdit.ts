import type { Bean } from '../context/bean';
import type { AgColumn } from '../entities/agColumn';
import type { AgProvidedColumnGroup } from '../entities/agProvidedColumnGroup';
import type { IDeferredColumnStaging } from './iColumnStateUpdateStrategy';
import type { MenuItemDef } from './menuItem';

/** @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export interface IColumnHeaderEditService extends Bean {
    /** The "Edit Column Name" menu item for the column or group, or `null` when it is not editable. */
    getEditColumnNameMenuItem(
        target: AgColumn | AgProvidedColumnGroup,
        staging?: IDeferredColumnStaging
    ): MenuItemDef | null;
    /** Sets the column or group's header name, as the editor does; `null` reverts to its definition's. */
    applyHeaderName(target: AgColumn | AgProvidedColumnGroup, headerName: string | null): void;
    /** Whether the column or group's header name can be edited inline. */
    isEditable(target: AgColumn | AgProvidedColumnGroup): boolean;
    /** Open the header-name editor for the given column or column group; with a deferred Columns Tool Panel's
     *  `staging`, the name waits there for Apply. */
    showHeaderNameEditor(target: AgColumn | AgProvidedColumnGroup, staging?: IDeferredColumnStaging): void;
    /** Closes the editor opened with staging, as what it staged is discarded. */
    closeStagedEditor(): void;
    /** Whether the column's header is currently being edited and should be highlighted. */
    isHighlightedColumn(column: AgColumn): boolean;
    /** Whether the provided column group's header is currently being edited and should be highlighted. */
    isHighlightedGroup(columnGroup: AgProvidedColumnGroup): boolean;
    /** Called as a column or group name may have changed: the open editor shows its target's new name. */
    refreshEditedName(): void;
    /** The tool panel copy of a column group the open editor edits, else `null`. */
    getEditedPanelGroup(): AgProvidedColumnGroup | null;
    /**
     * Called by a tool panel that showed the edited group, after rebuilding: the group in its place,
     * or `null` when the rebuilt panel lacks it, which detaches the editor.
     */
    followPanelGroup(group: AgProvidedColumnGroup | null): void;
}
