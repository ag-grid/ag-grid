import type { BeanStub } from '../../context/beanStub';
import type { AgColumn, ColumnLane } from '../../entities/agColumn';
import type { CellFocusedEvent } from '../../events';
import type { RefreshRowsParams } from '../../interfaces/iCellsParams';
import type { ColumnPinnedSide } from '../../interfaces/iColumn';
import type { CellChangedEvent } from '../../interfaces/iRowNode';
import type { INotesFeature } from '../../interfaces/notes';
import type { CellCtrl } from '../cell/cellCtrl';
import type { ICellRenderer } from '../cellRenderers/iCellRenderer';

/** @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export type FullWidthTarget = {
    compBean: BeanStub;
    element: HTMLElement;
    column: AgColumn;
    pinned: ColumnPinnedSide;
};

export interface IRowModeFeature {
    initialiseComp(): void;
    /** `indexChanged`: the row's index changed too, its cells told before each refreshes. */
    refreshRow(params: RefreshRowsParams, indexChanged: boolean): void;
    shouldCreateCellSections(): boolean;
    getAllCellCtrls(): CellCtrl[];
    recreateCell(cellCtrl: CellCtrl): void;
    destroyCells(): void;
    /** Called by the row as it is destroyed, before its cells are. */
    destroy(): void;
    isSuppressMouseEvent(mouseEvent: MouseEvent): boolean;
    onDisplayedColumnsChanged(): void;
    onVirtualColumnsChanged(): void;
    onSpannedCellsUpdated(): void;
    /** Tells the row's cells a cell's value changed; absent where the row draws no cells. */
    onCellChanged?(event: CellChangedEvent): void;
    /** Tells the row's cells its new index; absent where the row draws no cells. */
    onRowIndexChanged?(): void;
    /** Follows a new definition of its group column, or of `autoGroupColumnDef` (null) for a row grouped by none. */
    onGroupColRedefined?(column: AgColumn | null): void;

    // Optional Features
    getModeCellRenderers?(): (ICellRenderer | null | undefined)[] | undefined;
    isTextTruncated?(element: HTMLElement): boolean | undefined;
    setupFocus?(): void;
    onRowFocused?(event?: CellFocusedEvent): void;
    renderFocusedCell?(): void;
    getRowContentElement?(): HTMLElement | null;
    getNavigationColumn?(): AgColumn;
    onKeyboardNavigate?(keyboardEvent: KeyboardEvent): void;
    onTabKeyDown?(keyboardEvent: KeyboardEvent): void;
    onRowMouseDown?(mouseEvent: MouseEvent): void;
    setupDetailRowAutoHeight?(eGui: HTMLElement): void;
    prepareInitialCellCtrls?(): void;
    refreshSpans?(): void;
    getColSpans?(): number[] | undefined;
    getCellCtrl?(column: AgColumn): CellCtrl | undefined;
    getOwnCellCtrl?(column: AgColumn): CellCtrl | undefined;
    releaseKeptCells?(afterEdit: boolean): void;
    getInitialCellCtrls?(lane: ColumnLane): CellCtrl[] | undefined;

    // Target resolution
    getTargets?(): FullWidthTarget[];
    getTarget?(element?: EventTarget | null): FullWidthTarget | undefined;
    findInfoForEvent?(event?: Event): { column: AgColumn; pinned: ColumnPinnedSide } | undefined;

    // Notes
    getNotesFeature?(): INotesFeature | undefined;

    // CSS classes hook
    addInitialRowClasses?(classes: string[]): void;
}
