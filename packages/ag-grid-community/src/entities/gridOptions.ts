/************************************************************************************************
 * If you change the GridOptions interface, you must also update PropertyKeys to be consistent. *
 ************************************************************************************************/
import type { AgChartTheme, AgChartThemeOverrides } from 'ag-charts-types';
import type { StaticCssTheme, Theme } from 'ag-stack';

import type { IsRowValidDropPositionCallback } from '../dragAndDrop/rowDragTypes';
import type { AgPublicEventType } from '../eventTypes';
import type {
    AdvancedFilterBuilderVisibleChangedEvent,
    AsyncTransactionsFlushedEvent,
    BatchEditingStartedEvent,
    BatchEditingStoppedEvent,
    BodyScrollEndEvent,
    BodyScrollEvent,
    BulkEditingStartedEvent,
    BulkEditingStoppedEvent,
    CalculatedColumnChangedEvent,
    CalculatedColumnCreatedEvent,
    CalculatedColumnExpressionChangedEvent,
    CalculatedColumnRemovedEvent,
    CalculatedColumnValidationStateChangedEvent,
    CellClickedEvent,
    CellContextMenuEvent,
    CellDoubleClickedEvent,
    CellEditRequestEvent,
    CellEditingStartedEvent,
    CellEditingStoppedEvent,
    CellFocusedEvent,
    CellKeyDownEvent,
    CellMouseDownEvent,
    CellMouseOutEvent,
    CellMouseOverEvent,
    CellSelectionChangedEvent,
    CellSelectionDeleteEndEvent,
    CellSelectionDeleteStartEvent,
    CellValueChangedEvent,
    ChartCreatedEvent,
    ChartDestroyedEvent,
    ChartOptionsChangedEvent,
    ChartRangeSelectionChangedEvent,
    ColumnEverythingChangedEvent,
    ColumnGroupOpenedEvent,
    ColumnHeaderClickedEvent,
    ColumnHeaderContextMenuEvent,
    ColumnHeaderMouseLeaveEvent,
    ColumnHeaderMouseOverEvent,
    ColumnHeaderNameChangedEvent,
    ColumnMenuVisibleChangedEvent,
    ColumnMovedEvent,
    ColumnPinnedEvent,
    ColumnPivotChangedEvent,
    ColumnPivotModeChangedEvent,
    ColumnResizedEvent,
    ColumnRowGroupChangedEvent,
    ColumnValueChangedEvent,
    ColumnVisibleEvent,
    ColumnsResetEvent,
    ComponentStateChangedEvent,
    ContextMenuVisibleChangedEvent,
    CutEndEvent,
    CutStartEvent,
    DisplayedColumnsChangedEvent,
    DragCancelledEvent,
    DragStartedEvent,
    DragStoppedEvent,
    ExpandOrCollapseAllEvent,
    ExportEndEvent,
    ExportStartEvent,
    FillEndEvent,
    FillStartEvent,
    FilterChangedEvent,
    FilterModifiedEvent,
    FilterOpenedEvent,
    FilterUiChangedEvent,
    FindChangedEvent,
    FirstDataRenderedEvent,
    FloatingFilterUiChangedEvent,
    FullWidthCellKeyDownEvent,
    GridColumnsChangedEvent,
    GridPreDestroyedEvent,
    GridReadyEvent,
    GridSizeChangedEvent,
    HeaderFocusedEvent,
    IssueRaisedEvent,
    ModelUpdatedEvent,
    NewColumnsLoadedEvent,
    PaginationChangedEvent,
    PasteEndEvent,
    PasteStartEvent,
    PinnedRowDataChangedEvent,
    PinnedRowsChangedEvent,
    PivotMaxColumnsExceededEvent,
    RangeDeleteEndEvent,
    RangeDeleteStartEvent,
    RangeSelectionChangedEvent,
    RedoEndedEvent,
    RedoStartedEvent,
    RowClickedEvent,
    RowDataUpdatedEvent,
    RowDoubleClickedEvent,
    RowDragCancelEvent,
    RowDragEndEvent,
    RowDragEnterEvent,
    RowDragLeaveEvent,
    RowDragMoveEvent,
    RowEditingStartedEvent,
    RowEditingStoppedEvent,
    RowGroupOpenedEvent,
    RowResizeEndedEvent,
    RowResizeStartedEvent,
    RowSelectedEvent,
    RowValueChangedEvent,
    SelectionChangedEvent,
    SortChangedEvent,
    StateUpdatedEvent,
    StoreRefreshedEvent,
    ToolPanelSizeChangedEvent,
    ToolPanelVisibleChangedEvent,
    TooltipHideEvent,
    TooltipShowEvent,
    UndoEndedEvent,
    UndoStartedEvent,
    ViewportChangedEvent,
    VirtualColumnsChangedEvent,
    VirtualRowRemovedEvent,
} from '../events';
import type { AutoSizeStrategy } from '../interfaces/autoSize';
import type { EditStrategyType } from '../interfaces/editStrategyType';
import type { EditValidationCommitType } from '../interfaces/editValidationCommitType';
import type {
    CsvExportParams,
    ProcessCellForClipboard,
    ProcessCellFromClipboard,
    ProcessGroupHeaderForClipboard,
    ProcessHeaderForClipboard,
} from '../interfaces/exportParams';
import type { FormulaDataSource, FormulaFuncs } from '../interfaces/formulas';
import type { GridState } from '../interfaces/gridState';
import type { IAdvancedFilterBuilderParams } from '../interfaces/iAdvancedFilterBuilderParams';
import type { IAdvancedFilterParams } from '../interfaces/iAdvancedFilterParams';
import type { AlignedGrid } from '../interfaces/iAlignedGrid';
import type { CalculatedColumnsGridOption } from '../interfaces/iCalculatedColumns';
import type {
    DoesExternalFilterPass,
    FillOperation,
    FocusGridInnerElement,
    FullRowEditValidationParams,
    GetBusinessKeyForNode,
    GetChartMenuItemsParams,
    GetChartToolbarItemsParams,
    GetChildCount,
    GetColumnDropZoneMenuItemsParams,
    GetColumnMenuItemsParams,
    GetContextMenuItemsParams,
    GetGroupAggFilteringParams,
    GetGroupIncludeFooterParams,
    GetGroupIncludeTotalRowParams,
    GetGroupRowAgg,
    GetLocaleText,
    GetMainMenuItemsParams,
    GetRowHeight,
    GetRowIdParams,
    GetServerSideGroupLevelParams,
    InitialGroupOrderComparator,
    IsApplyServerSideTransactionParams,
    IsExternalFilterPresent,
    IsFullWidthRow,
    IsGroupOpenByDefault,
    IsMasterOpenByDefault,
    IsServerSideGroupOpenByDefault,
    NavigateToNextCell,
    NavigateToNextHeader,
    PaginationNumberFormatter,
    PostProcessPopup,
    PostSortRows,
    ProcessDataFromClipboard,
    ProcessRowPostCreate,
    ProcessUnpinnedColumns,
    SendToClipboard,
    SetFillValueCallback,
    TabToNextCell,
    TabToNextGridContainer,
    TabToNextHeader,
} from '../interfaces/iCallbackParams';
import type {
    ChartToolPanelsDef,
    ChartToolbarMenuItemOptions,
    DefaultChartMenuItem,
} from '../interfaces/iChartOptions';
import type { Column } from '../interfaces/iColumn';
import type { ColumnHeaderEditOptions } from '../interfaces/iColumnHeaderEdit';
import type { AgGridCommon } from '../interfaces/iCommon';
import type { IDatasource } from '../interfaces/iDatasource';
import type { ExcelExportParams, ExcelStyle } from '../interfaces/iExcelCreator';
import type { ProcessFileInputParams } from '../interfaces/iFileProcessor';
import type { AlwaysPassFilter, FilterHandlers, QuickFilterMatcher, QuickFilterParser } from '../interfaces/iFilter';
import type { FindOptions } from '../interfaces/iFind';
import type { ILoadingCellRendererParams } from '../interfaces/iLoadingCellRenderer';
import type { PdfExportParams } from '../interfaces/iPdfCreator';
import type { RowDragTextFunc } from '../interfaces/iRowDragItem';
import type { RowModelType } from '../interfaces/iRowModel';
import type { IRowNode, RowPinnedType } from '../interfaces/iRowNode';
import type { IServerSideDatasource } from '../interfaces/iServerSideDatasource';
import type { SideBarDef } from '../interfaces/iSideBar';
import type { AccentedSortOptions, SortDirection } from '../interfaces/iSort';
import type { StatusBar } from '../interfaces/iStatusPanel';
import type { Toolbar } from '../interfaces/iToolbar';
import type { ViewSubscriptionOptions } from '../interfaces/iViewSubscription';
import type { IViewportDatasource } from '../interfaces/iViewportDatasource';
import type {
    DefaultColumnDropZoneMenuItem,
    DefaultColumnMenuItem,
    DefaultMenuItem,
    MenuItemDef,
} from '../interfaces/menuItem';
import type { FullWidthNotesDataSource, NotesDataSource } from '../interfaces/notes';
import type { RowNumbersOptions } from '../interfaces/rowNumbers';
import type { OverlaySelectorFunc, OverlayType } from '../rendering/overlays/overlayComponent';
import type {
    TooltipCallbackParams,
    TooltipContentParams,
    TooltipPosition,
    TooltipPositionCallback,
} from '../tooltip/tooltipComponent';
import type { Icons } from '../utils/icon';
import type {
    CheckboxSelectionCallback,
    ColDef,
    ColGroupDef,
    ColTypeDefs,
    GroupHierarchyConfig,
    IAggFuncs,
} from './colDef';
import type { DataTypeDefinitions } from './dataType';

export interface GridOptions<TData = any> {
    // ******************************************************************************************************
    // If you change the properties on this interface, you must also update PropertyKeys to be consistent. *
    // ******************************************************************************************************

    // *** Accessories *** //
    /**
     * Specifies the toolbar items to use in the toolbar.
     * @agModule `ToolbarModule`
     */
    toolbar?: Toolbar;
    /**
     * Specifies the status bar components to use in the status bar.
     * @agModule `StatusBarModule`
     */
    statusBar?: StatusBar;
    /**
     * Specifies the side bar components.
     * @agModule `SideBarModule`
     */
    sideBar?: SideBarDef | string | string[] | boolean | null;
    /**
     * Set to `true` to not show the context menu. Use if you don't want to use the default 'right click' context menu.
     * @default false
     */
    suppressContextMenu?: boolean;
    /**
     * When using `suppressContextMenu`, you can use the `onCellContextMenu` function to provide your own code to handle cell `contextmenu` events.
     * This flag is useful to prevent the browser from showing its default context menu.
     * @default false
     */
    preventDefaultOnContextMenu?: boolean;
    /**
     * Allows context menu to show, even when `Ctrl` key is held down.
     * @default false
     * @agModule `ContextMenuModule`
     */
    allowContextMenuWithControlKey?: boolean;
    /**
     * Changes the display type of the column menu.
     * `'new'` just displays the main list of menu items. `'legacy'` displays a tabbed menu.
     * @default 'new'
     * @initial
     */
    columnMenu?: 'legacy' | 'new';
    /**
     * Only recommended for use if `columnMenu = 'legacy'`.
     * When `true`, the column menu button will always be shown.
     * When `false`, the column menu button will only show when the mouse is over the column header.
     * When using `columnMenu = 'legacy'`, this will default to `false` instead of `true`.
     * @default true
     */
    suppressMenuHide?: boolean;
    /**
     * Set to `true` to use the browser's default tooltip instead of using the grid's Tooltip Component.
     * @default false
     * @initial
     * @agModule `TooltipModule`
     */
    enableBrowserTooltips?: boolean;
    /**
     * Set to `true` to show hints on supported built-in controls.
     * Automatic and configured text tooltips and validation tooltips are unaffected.
     * @default false
     * @agModule `TooltipModule`
     */
    enableControlTooltips?: boolean;
    /**
     * Custom component for built-in control hints only, separate from a column's `tooltipComponent`.
     * Receives `IBuiltInTooltipParams`.
     * @agModule `TooltipModule`
     */
    builtInTooltipComponent?: any;
    /** Additional parameters for `builtInTooltipComponent`. */
    builtInTooltipComponentParams?: any;
    /**
     * The trigger that will cause tooltips to show and hide.
     * Applies wherever grid tooltips are supported, including cells, headers, set filter values and menu items.
     *  - `hover` - The tooltip will show/hide when its element is hovered.
     *  - `focus` - The tooltip shows on keyboard focus after `tooltipShowDelay`.
     *  - `hoverOrFocus` - The tooltip shows on hover or keyboard focus after `tooltipShowDelay`.
     * Source-specific show delays take precedence in all modes.
     * Enabled control tooltips show on hover and immediately on visible keyboard focus, and close on click.
     * @default 'hover'
     * @initial
     * @agModule `TooltipModule`
     */
    tooltipTrigger?: 'hover' | 'focus' | 'hoverOrFocus';
    /**
     * Preferred tooltip placement. Flips or shifts to stay within the available space.
     * Return `undefined` for the default: towards the grid for Side Bar tabs, beside column-group and header select-all controls, `top` for other controls, otherwise `top-start`.
     * Does not apply to browser tooltips.
     * @agModule `TooltipModule`
     */
    tooltipPosition?: TooltipPosition | TooltipPositionCallback<TData>;
    /**
     * Anchor for hover tooltips. Focus and built-in control tooltips always use the target; mouse tracking uses the pointer.
     * Does not apply to browser tooltips.
     * @default 'target'
     * @agModule `TooltipModule`
     */
    tooltipAnchor?: 'target' | 'pointer';
    /**
     * Distance in pixels from the anchor, with an inward inset on aligned edges.
     * A number applies to both axes; an object sets each axis separately. Centred alignment has no inset.
     * Does not apply to browser tooltips.
     * @default 6
     * @agModule `TooltipModule`
     */
    tooltipOffset?: number | { vertical: number; horizontal: number };
    /**
     * Provides a plain-text accessible description, available on focus before the visual tooltip appears.
     * Use this for custom tooltips whose resolved `params.value` is structured data.
     * Return `undefined` to use the resolved textual value, or `null` / an empty string for no description.
     * @agModule `TooltipModule`
     */
    getTooltipAriaDescription?: (params: TooltipContentParams<TData>) => string | null | undefined;
    /**
     * The delay in milliseconds before a tooltip shows on hover or focus.
     * Enabled control tooltips use this delay on hover but show immediately on visible keyboard focus.
     * Filter Apply-button validation and Advanced Filter validation tooltips override this delay with 1000ms.
     * Pointer switching uses `tooltipSwitchShowDelay` instead.
     * **Note:** This property does not work if `enableBrowserTooltips` is `true`.
     * @default 2000
     * @agModule `TooltipModule`
     */
    tooltipShowDelay?: number;
    /**
     * The delay in milliseconds before a tooltip is shown when moving the pointer from one tooltip-enabled element to
     * another while the previous tooltip is still visible or pending hide.
     * **Note:** This property does not work if `enableBrowserTooltips` is `true`.
     * @default 200
     * @agModule `TooltipModule`
     */
    tooltipSwitchShowDelay?: number;
    /**
     * An optional timeout in milliseconds after a tooltip appears. By default there is no timed hide.
     * A timeout does not close an interactive tooltip while keyboard focus is inside it.
     * **Note:** This property does not work if `enableBrowserTooltips` is `true`.
     * @agModule `TooltipModule`
     */
    tooltipHideDelay?: number;
    /**
     * Set to `true` to have tooltips follow the cursor once they are displayed.
     * Does not apply to built-in control tooltips.
     * @default false
     * @initial
     * @agModule `TooltipModule`
     */
    tooltipMouseTrack?: boolean;
    /**
     * Controls tooltips for grid-rendered text, including cells, headers, Set Filter items and tool panel labels.
     * - `auto` - Automatically shows truncated text and configured tooltips with different content.
     * - `standard` - Shows only configured tooltips, without requiring truncation.
     * - `whenTruncated` - Shows only configured tooltips, and only when the target text is truncated.
     * - `whenDifferent` - Shows only configured tooltips that differ from the default tooltip value:
     *   the formatted value when available, otherwise the raw value.
     * Applies to browser tooltips too. Custom components can supply their own display predicate.
     * @default 'standard'
     * @agModule `TooltipModule`
     */
    tooltipShowMode?: 'auto' | 'standard' | 'whenTruncated' | 'whenDifferent';
    /**
     * Set to `true` for custom tooltip content containing focusable controls. Tab can enter the tooltip and
     * Escape closes it and returns focus to its source. All tooltips remain visible while hovered.
     * A callback receives the source parameters and decides separately each time a tooltip opens.
     * Does not apply to browser tooltips.
     * @default false
     * @initial
     * @agModule `TooltipModule`
     */
    tooltipInteraction?: boolean | ((params: TooltipCallbackParams<TData>) => boolean);
    /**
     * DOM element to use as the popup parent for grid popups (context menu, column menu etc).
     */
    popupParent?: HTMLElement | null;

    // *** Clipboard *** //
    /**
     * Set to `true` to also include headers when copying to clipboard using `Ctrl + C` clipboard.
     * @default false
     * @agModule `ClipboardModule`
     */
    copyHeadersToClipboard?: boolean;
    /**
     * Set to `true` to also include group headers when copying to clipboard using `Ctrl + C` clipboard.
     * @default false
     * @agModule `ClipboardModule`
     */
    copyGroupHeadersToClipboard?: boolean;
    /**
     * Specify the delimiter to use when copying to clipboard.
     * @default '\t'
     * @agModule `ClipboardModule`
     */
    clipboardDelimiter?: string;
    /**
     * Set to `true` to copy the cell range or focused cell to the clipboard and never the selected rows.
     * @default false
     * @deprecated v32.2 Use `rowSelection.copySelectedRows` instead.
     */
    suppressCopyRowsToClipboard?: boolean;
    /**
     * Set to `true` to copy rows instead of ranges when a range with only a single cell is selected.
     * @default false
     * @deprecated v32.2 Use `rowSelection.copySelectedRows` instead.
     */
    suppressCopySingleCellRanges?: boolean;
    /**
     * Set to `true` to always remove a trailing empty line from pasted data.
     * Usually not needed: the grid removes the extra line added by Excel for Windows automatically.
     * Unlike the automatic handling, this also removes a blank last row that was part of the copied range.
     * @default false
     * @agModule `ClipboardModule`
     */
    suppressLastEmptyLineOnPaste?: boolean;
    /**
     * Set to `true` to turn off paste operations within the grid.
     * @default false
     * @agModule `ClipboardModule`
     */
    suppressClipboardPaste?: boolean;
    /**
     * Set to `true` to stop the grid trying to use the Clipboard API, if it is blocked, and immediately fallback to the workaround.
     * @default false
     * @agModule `ClipboardModule`
     */
    suppressClipboardApi?: boolean;
    /**
     * Set to `true` to block **cut** operations within the grid.
     * @default false
     * @agModule `ClipboardModule`
     */
    suppressCutToClipboard?: boolean;

    // *** Columns *** //
    /**
     * Array of Column / Column Group definitions.
     */
    columnDefs?: (ColDef<TData> | ColGroupDef<TData>)[] | null;
    /**
     * A default column definition. Items defined in the actual column definitions get precedence.
     */
    defaultColDef?: ColDef<TData>;
    /**
     * A default column group definition. All column group definitions will use these properties, apart from `groupId`,
     * which is no group's id. Items defined in the actual column group definition get precedence.
     * @initial
     */
    defaultColGroupDef?: Partial<ColGroupDef<TData>>;
    /**
     * An object map of custom column types which contain groups of properties that column definitions can reuse by referencing in their `type` property.
     */
    columnTypes?: ColTypeDefs<TData>;
    /**
     * An object map of cell data types to their definitions.
     * Cell data types can either override/update the pre-defined data types
     * (`'text'`, `'number'`, `'boolean'`, `'date'`, `'dateString'`, `'dateTime'`, `'dateTimeString'` or `'object'`),
     * or can be custom data types.
     */
    dataTypeDefinitions?: DataTypeDefinitions<TData>;
    /**
     * Set to `true` to read the timezone in datetime strings for `dateTime` and `dateTimeString` cell data types.
     * A value ending in `Z` is read as UTC and one ending in an offset (`±hh:mm`, `±hhmm` or `±hh`) is read at that offset,
     * then edited and filtered as the equivalent local time.
     * Values without a timezone are read as local time either way.
     * Date Filter models for these columns are then produced as ISO 8601 UTC strings (`Date.toISOString()`),
     * and filter model values with a timezone are read at that timezone.
     * @default false
     * @initial
     */
    enableTimezoneConversion?: boolean;
    /**
     * Enables and configures Calculated Columns.
     * @agModule `CalculatedColumnsModule`
     */
    calculatedColumns?: CalculatedColumnsGridOption<TData>;
    /**
     * Configures editing of column and column group header names via the UI. Requires
     * `headerNameEditable` on the relevant Column or Column Group Definitions.
     * @agModule `ColumnHeaderEditModule`
     */
    columnHeaderEdit?: ColumnHeaderEditOptions;
    /**
     * Keeps the order of Columns maintained after new Column Definitions are updated.
     *
     * @default false
     */
    maintainColumnOrder?: boolean;

    /**
     * Resets pivot column order when impacted by filters, data or configuration changes
     *
     * @default false
     * @agModule `PivotModule`
     */
    enableStrictPivotColumnOrder?: boolean;
    /**
     * If `true`, then dots in field names (e.g. `'address.firstLine'`) are not treated as deep references. Allows you to use dots in your field name if you prefer.
     * @default false
     */
    suppressFieldDotNotation?: boolean;

    // *** Column Headers *** //
    /**
     * The height in pixels for the row containing the column label header. If not specified, it uses the theme value of `header-height`.
     */
    headerHeight?: number;
    /**
     * The height in pixels for the rows containing header column groups. If not specified, it uses `headerHeight`.
     */
    groupHeaderHeight?: number;
    /**
     * The height in pixels for the row containing the floating filters. If not specified, it uses the theme value of `header-height`.
     */
    floatingFiltersHeight?: number;
    /**
     * The height in pixels for the row containing the columns when in pivot mode. If not specified, it uses `headerHeight`.
     */
    pivotHeaderHeight?: number;
    /**
     * The height in pixels for the row containing header column groups when in pivot mode. If not specified, it uses `groupHeaderHeight`.
     */
    pivotGroupHeaderHeight?: number;
    /**
     * Hide any column header rows that would only contain padded groups.
     */
    hidePaddedHeaderRows?: boolean;

    // *** Column Moving *** //
    /**
     * Allow reordering and pinning columns by dragging columns from the Columns Tool Panel to the grid.
     * @default false
     * @agModule `ColumnsToolPanelModule`
     */
    allowDragFromColumnsToolPanel?: boolean;
    /**
     * Set to `true` to suppress column moving, i.e. to make the columns fixed position.
     * @default false
     */
    suppressMovableColumns?: boolean;
    /**
     * If `true`, the `ag-column-moving` class is not added to the grid while columns are moving. In the default themes, this results in no animation when moving columns.
     * @default false
     */
    suppressColumnMoveAnimation?: boolean;
    /**
     * Set to `true` to suppress moving columns while dragging the Column Header. This option highlights the position where the column will be placed and it will only move it on mouse up.
     * @default false
     */
    suppressMoveWhenColumnDragging?: boolean;
    /**
     * If `true`, when you drag a column out of the grid (e.g. to the group zone) the column is not hidden.
     * @default false
     */
    suppressDragLeaveHidesColumns?: boolean;

    /**
     * Enable to prevent column visibility changing when grouped columns are changed.
     * @default false
     */
    suppressGroupChangesColumnVisibility?: boolean | 'suppressHideOnGroup' | 'suppressShowOnUngroup';

    /**
     * By default, when a column is un-grouped, i.e. using the Row Group Panel, it is made visible in the grid. This property stops the column becoming visible again when un-grouping.
     * @default false
     * @deprecated v33.0.0 - Use `suppressGroupChangesColumnVisibility: 'suppressShowOnUngroup'` instead.
     */
    suppressMakeColumnVisibleAfterUnGroup?: boolean;

    /**
     * If `true`, when you drag a column into a row group panel the column is not hidden.
     * @default false
     * @deprecated v33.0.0 - Use `suppressGroupChangesColumnVisibility: 'suppressHideOnGroup'` instead.
     */
    suppressRowGroupHidesColumns?: boolean;

    // *** Column Sizing *** //
    /**
     * Set to `'shift'` to have shift-resize as the default resize operation (same as user holding down `Shift` while resizing).
     */
    colResizeDefault?: 'shift';
    /**
     * Suppresses auto-sizing columns for columns. In other words, double clicking a column's header's edge will not auto-size.
     * @default false
     * @initial
     */
    suppressAutoSize?: boolean;
    /**
     * Number of pixels to add to a column width after the [auto-sizing](./column-sizing/#auto-size-columns-to-fit-cell-contents) calculation.
     * Set this if you want to add extra room to accommodate (for example) sort icons, or some other dynamic nature of the header.
     * @default 20
     */
    autoSizePadding?: number;
    /**
     * Set this to `true` to skip the `headerName` when `autoSize` is called by default.
     * @default false
     * @initial
     * @agModule `ColumnAutoSizeModule`
     */
    skipHeaderOnAutoSize?: boolean;
    /**
     * Auto-size the columns when the grid is loaded. Can size to fit the grid width, fit a provided width, or fit the cell contents.
     * @initial
     * @agModule `ColumnAutoSizeModule`
     */
    autoSizeStrategy?: AutoSizeStrategy<TData>;
    /**
     * Set to `true` to animate changes to column width from auto-sizing, flex, showing or hiding columns, expanding or collapsing column groups, and applying column state or column definitions.
     * @default false
     */
    animateColumnResizing?: boolean;

    // *** Components *** //
    /**
     * A map of component names to components.
     * @initial
     */
    components?: Components;

    // *** Editing *** //
    /**
     * Set to `'fullRow'` to enable Full Row Editing. Otherwise leave blank to edit one cell at a time.
     * @agModule `TextEditorModule` / `LargeTextEditorModule` / `NumberEditorModule` / `DateEditorModule` / `CheckboxEditorModule` / `CustomEditorModule` / `SelectEditorModule` / `RichSelectModule`
     */
    editType?: EditStrategyType;

    /**
     * Determine the behavior when navigating to the next/previous editable cell. Default is to begin editing the cell.
     */
    suppressStartEditOnTab?: boolean;

    /**
     * Validates the Full Row Edit. Return non-empty, user-facing error messages, or `null` when the row is valid.
     * Only relevant when `editType="fullRow"`.
     * @agModule `TextEditorModule` / `LargeTextEditorModule` / `NumberEditorModule` / `DateEditorModule` / `CheckboxEditorModule` / `CustomEditorModule` / `SelectEditorModule` / `RichSelectModule`
     */
    getFullRowEditValidationErrors?: GetFullRowEditValidationErrors;

    /**
     * Set to `block` to block the commit of invalid cell edits, keeping editors open.
     */
    invalidEditValueMode?: EditValidationCommitType;

    /**
     * Set to `true` to enable Single Click Editing for cells, to start editing with a single click.
     * @default false
     * @agModule `TextEditorModule` / `LargeTextEditorModule` / `NumberEditorModule` / `DateEditorModule` / `CheckboxEditorModule` / `CustomEditorModule` / `SelectEditorModule` / `RichSelectModule`
     */
    singleClickEdit?: boolean;
    /**
     * Set to `true` so that neither single nor double click starts editing.
     * @default false
     * @agModule `TextEditorModule` / `LargeTextEditorModule` / `NumberEditorModule` / `DateEditorModule` / `CheckboxEditorModule` / `CustomEditorModule` / `SelectEditorModule` / `RichSelectModule`
     */
    suppressClickEdit?: boolean;

    /**
     * Set to `true` to stop the grid updating data after `Edit`, `Clipboard` and `Fill Handle` operations. When this is set, it is intended the application will update the data, eg in an external immutable store, and then pass the new dataset to the grid. <br />**Note:** `rowNode.setDataValue()` does not update the value of the cell when this is `True`, it fires `onCellEditRequest` instead.
     * @default false
     * @agModule `TextEditorModule` / `LargeTextEditorModule` / `NumberEditorModule` / `DateEditorModule` / `CheckboxEditorModule` / `CustomEditorModule` / `SelectEditorModule` / `RichSelectModule`
     */
    readOnlyEdit?: boolean;

    /**
     * Set this to `true` to stop cell editing when grid loses focus.
     * The default is that the grid stays editing until focus goes onto another cell.
     * @default false
     * @initial
     * @agModule `TextEditorModule` / `LargeTextEditorModule` / `NumberEditorModule` / `DateEditorModule` / `CheckboxEditorModule` / `CustomEditorModule` / `SelectEditorModule` / `RichSelectModule`
     */
    stopEditingWhenCellsLoseFocus?: boolean;
    /**
     * Set to `true` along with `enterNavigatesVerticallyAfterEdit` to have Excel-style behaviour for the `Enter` key.
     * i.e. pressing the `Enter` key will move down to the cell beneath and `Shift+Enter` will move up to the cell above.
     * @default false
     * @agModule `TextEditorModule` / `LargeTextEditorModule` / `NumberEditorModule` / `DateEditorModule` / `CheckboxEditorModule` / `CustomEditorModule` / `SelectEditorModule` / `RichSelectModule`
     */
    enterNavigatesVertically?: boolean;
    /**
     * Set to `true` along with `enterNavigatesVertically` to have Excel-style behaviour for the 'Enter' key.
     * i.e. pressing the Enter key will move down to the cell beneath and Shift+Enter key will move up to the cell above.
     * @default false
     * @agModule `TextEditorModule` / `LargeTextEditorModule` / `NumberEditorModule` / `DateEditorModule` / `CheckboxEditorModule` / `CustomEditorModule` / `SelectEditorModule` / `RichSelectModule`
     */
    enterNavigatesVerticallyAfterEdit?: boolean;
    /**
     * Forces Cell Editing to start when backspace is pressed. This is only relevant for MacOS users.
     * @agModule `TextEditorModule` / `LargeTextEditorModule` / `NumberEditorModule` / `DateEditorModule` / `CheckboxEditorModule` / `CustomEditorModule` / `SelectEditorModule` / `RichSelectModule`
     */
    enableCellEditingOnBackspace?: boolean;
    /**
     * Set to `true` to enable Undo / Redo while editing.
     * @initial
     * @agModule `UndoRedoEditModule`
     */
    undoRedoCellEditing?: boolean;
    /**
     * Set the size of the undo / redo stack.
     * @default 10
     * @initial
     * @agModule `UndoRedoEditModule`
     */
    undoRedoCellEditingLimit?: number;

    // *** Export *** //
    /**
     * A default configuration object used to export to CSV.
     * @agModule `CsvExportModule`
     */
    defaultCsvExportParams?: CsvExportParams;
    /**
     * Prevents the user from exporting the grid to CSV.
     * @default false
     */
    suppressCsvExport?: boolean;
    /**
     * A default configuration object used to export to Excel.
     * @agModule `ExcelExportModule`
     */
    defaultExcelExportParams?: ExcelExportParams;
    /**
     * Prevents the user from exporting the grid to Excel.
     * @default false
     */
    suppressExcelExport?: boolean;
    /**
     * A default configuration object used to export to PDF.
     * @agModule `PdfExportModule`
     */
    defaultPdfExportParams?: PdfExportParams;
    /**
     * Prevents the user from exporting the grid to PDF.
     * @default false
     */
    suppressPdfExport?: boolean;
    /**
     * A list (array) of Excel styles to be used when exporting to Excel with styles.
     * @initial
     * @agModule `ExcelExportModule`
     */
    excelStyles?: ExcelStyle[];

    // *** Find *** //
    /**
     * Text to find within the grid.
     * @agModule `FindModule`
     */
    findSearchValue?: string;
    /**
     * Options for the Find feature.
     * @agModule `FindModule`
     */
    findOptions?: FindOptions;

    // *** Filter *** //
    /**
     * Rows are filtered using this text as a Quick Filter.
     * Only supported for Client-Side Row Model.
     * @agModule `QuickFilterModule`
     */
    quickFilterText?: string;
    /**
     * Set to `true` to turn on the Quick Filter cache, used to improve performance when using the Quick Filter.
     * @default false
     * @initial
     * @agModule `QuickFilterModule`
     */
    cacheQuickFilter?: boolean;
    /**
     * Hidden columns are excluded from the Quick Filter by default, except those hidden because they are row grouped.
     * To include every hidden column, set to `true`.
     * @default false
     * @agModule `QuickFilterModule`
     */
    includeHiddenColumnsInQuickFilter?: boolean;
    /**
     * Changes how the Quick Filter splits the Quick Filter text into search terms.
     * @agModule `QuickFilterModule`
     */
    quickFilterParser?: QuickFilterParser;
    /**
     * Changes the matching logic for whether a row passes the Quick Filter.
     * @agModule `QuickFilterModule`
     */
    quickFilterMatcher?: QuickFilterMatcher;
    /**
     * When pivoting, Quick Filter is only applied on the pivoted data
     * (or aggregated data if `groupAggFiltering = true`).
     * Set to `true` to apply Quick Filter before pivoting (/aggregating) instead.
     * @default false
     * @agModule `QuickFilterModule`
     */
    applyQuickFilterBeforePivotOrAgg?: boolean;
    /**
     * Set to `true` to override the default tree data filtering behaviour to instead exclude child nodes from filter results.
     * @default false
     * @agModule `TreeDataModule`
     */
    excludeChildrenWhenTreeDataFiltering?: boolean;
    /**
     * Set to true to enable the Advanced Filter.
     * @default false
     * @agModule `AdvancedFilterModule`
     */
    enableAdvancedFilter?: boolean;
    /**
     * Allows rows to always be displayed, even if they don't match the applied filtering.
     * Return `true` for the provided row to always be displayed.
     * Only works with the Client-Side Row Model.
     * @agModule `TextFilterModule` / `NumberFilterModule` / `DateFilterModule` / `SetFilterModule` / `MultiFilterModule` / `CustomFilterModule` / `QuickFilterModule` / `ExternalFilterModule` / `AdvancedFilterModule`
     */
    alwaysPassFilter?: AlwaysPassFilter<TData>;

    /**
     * Hidden columns are excluded from the Advanced Filter by default.
     * To include hidden columns, set to `true`.
     * @default false
     * @agModule `AdvancedFilterModule`
     */
    includeHiddenColumnsInAdvancedFilter?: boolean;
    /**
     * DOM element to use as the parent for the Advanced Filter to allow it to appear outside of the grid.
     * Set to `null` or `undefined` to appear inside the grid.
     * @agModule `AdvancedFilterModule`
     */
    advancedFilterParent?: HTMLElement | null;
    /**
     * Customise the parameters passed to the Advanced Filter Builder.
     * @agModule `AdvancedFilterModule`
     */
    advancedFilterBuilderParams?: IAdvancedFilterBuilderParams;
    /**
     * Customise the parameters passed to the Advanced Filter
     * @agModule `AdvancedFilterModule`
     */
    advancedFilterParams?: IAdvancedFilterParams;
    /**
     * When using AG Grid Enterprise, the Set Filter is used by default when `filter: true` is set on column definitions.
     * Set to `true` to prevent this and instead use the Text Filter, Number Filter or Date Filter based on the cell data type,
     * the same as when using AG Grid Community.
     * @default false
     * @initial
     * @agModule TextFilterModule / NumberFilterModule / DateFilterModule / MultiFilterModule / CustomFilterModule
     */
    suppressSetFilterByDefault?: boolean;
    /**
     * Enable filter handlers for custom filter components.
     * Requires all custom filters to be implemented using handlers.
     *
     * Note that grid-provided filters (except for the Multi Filter) always use filter handlers.
     * The Multi Filter will also use a filter handler if this is enabled.
     *
     * The default will become `true` in a future version. Setting `false` (legacy filter mode) is deprecated in v37, and legacy filter mode and this option will be removed in a future major version. See [Migrating to Filter Handlers](https://www.ag-grid.com/javascript-data-grid/enable-filter-handlers-migration/).
     * @initial
     */
    enableFilterHandlers?: boolean;
    /**
     * A map of filter handler key to filter handler function.
     * Allows for filter handler keys to be used in `colDef.filter.handler`.
     * @initial
     */
    filterHandlers?: FilterHandlers<TData>;

    // *** Integrated Charts *** //
    /**
     * Set to `true` to allow users to create Integrated Charts from the grid UI, e.g. via the
     * `chartRange` and `pivotChart` context menu items shown by default. Menu items requested by
     * name via `getContextMenuItems` or `colDef.contextMenuItems` are shown regardless, and charts
     * created programmatically through the Grid API do not require this option.
     * @default false
     * @agModule `IntegratedChartsModule`
     */
    enableCharts?: boolean;
    /**
     * Hidden columns are included in charts by default, and remain in a chart if hidden after being added.
     * Set to `false` to exclude hidden columns from charts, and to remove a column from a chart when it is hidden.
     * Does not apply to Pivot Charts, whose columns always mirror the grid's displayed columns.
     * @default true
     * @agModule `IntegratedChartsModule`
     */
    includeHiddenColumnsInCharts?: boolean;
    /**
     * The list of chart themes that a user can choose from in the chart panel.
     * @default ['ag-default', 'ag-material', 'ag-sheets', 'ag-polychroma', 'ag-vivid'];
     * @initial
     * @agModule `IntegratedChartsModule`
     */
    chartThemes?: string[];
    /**
     * A map containing custom chart themes.
     * @initial
     * @agModule `IntegratedChartsModule`
     */
    customChartThemes?: CustomChartThemes;
    /**
     * Chart theme overrides applied to all themes.
     * @initial
     * @agModule `IntegratedChartsModule`
     */
    chartThemeOverrides?: AgChartThemeOverrides;
    /**
     * Allows customisation of the Chart Tool Panels, such as changing the tool panels visibility and order, as well as choosing which charts should be displayed in the chart panel.
     * @initial
     * @agModule `IntegratedChartsModule`
     */
    chartToolPanelsDef?: ChartToolPanelsDef;
    /**
     * Get chart menu items. Only applies when using AG Charts Enterprise.
     * @agModule `IntegratedChartsModule`
     */
    chartMenuItems?: (DefaultChartMenuItem | MenuItemDef<TData>)[] | GetChartMenuItems<TData>;

    // *** Loading Cell Renderers *** //
    /**
     * Provide your own loading cell renderer to use when data is loading via a DataSource or when a cell renderer is deferred.
     * See [Loading Cell Renderer](https://www.ag-grid.com/javascript-data-grid/component-loading-cell-renderer/) for framework specific implementation details.
     */
    loadingCellRenderer?: any;
    /**
     * Params to be passed to the `loadingCellRenderer` component.
     */
    loadingCellRendererParams?: any;
    /**
     * Callback to select which loading cell renderer to be used when data is loading via a DataSource or when a cell renderer is deferred.
     * @initial
     */
    loadingCellRendererSelector?: LoadingCellRendererSelectorFunc<TData>;

    // *** Localisation *** //
    // just set once
    /**
     * A map of key->value pairs for localising text within the grid.
     * @initial
     * @agModule `LocaleModule`
     */
    localeText?: LocaleText;

    // *** Master Detail *** //
    /**
     * Set to `true` to enable Master Detail.
     * @default false
     * @agModule `MasterDetailModule`
     */
    masterDetail?: boolean;
    /**
     * Set to `true` to keep detail rows for when they are displayed again.
     * @default false
     * @initial
     * @agModule `MasterDetailModule`
     */
    keepDetailRows?: boolean;
    /**
     * Sets the number of details rows to keep.
     * @default 10
     * @initial
     * @agModule `MasterDetailModule`
     */
    keepDetailRowsCount?: number;

    /**
     * Provide a custom `detailCellRenderer` to use when a master row is expanded.
     * See [Detail Cell Renderer](https://www.ag-grid.com/javascript-data-grid/master-detail-custom-detail/) for framework specific implementation details.
     * @agModule `MasterDetailModule`
     */
    detailCellRenderer?: any;
    /**
     * Specifies the params to be used by the Detail Cell Renderer. Can also be a function that provides the params to enable dynamic definitions of the params.
     * @agModule `MasterDetailModule`
     */
    detailCellRendererParams?: any;

    /**
     * Set fixed height in pixels for each detail row.
     * @initial
     * @agModule `MasterDetailModule`
     */
    detailRowHeight?: number;
    /**
     * Set to `true` to have the detail grid dynamically change it's height to fit it's rows.
     * @initial
     * @agModule `MasterDetailModule`
     */
    detailRowAutoHeight?: boolean;

    // *** Miscellaneous *** //
    // changeable, but no immediate impact
    /**
     * Provides a context object that is provided to different callbacks the grid uses. Used for passing additional information to the callbacks used by your application.
     * @initial
     */
    context?: any;

    /**
     *
     * A list of grids to treat as Aligned Grids.
     * Provide a list if the grids / apis already exist or return via a callback to allow the aligned grids to be retrieved asynchronously.
     * If grids are aligned then the columns and horizontal scrolling will be kept in sync.
     * @agModule `AlignedGridsModule`
     */
    alignedGrids?: AlignedGrid[] | (() => AlignedGrid[]);
    /**
     * Change this value to set the tabIndex order of the Grid within your application.
     * @default 0
     * @initial
     */
    tabIndex?: number;
    /**
     * Set to `true` to hide the clear button shown in supported input fields when they contain a value.
     * @default false
     */
    suppressInputClearButton?: boolean;
    /**
     * Set to `true` to enable the browser's autocomplete/autofill behaviour for eligible grid input fields.
     * Inputs that provide grid-owned suggestions, such as Rich Select and Advanced Filter inputs, keep browser autocomplete disabled.
     * @default false
     */
    enableInputAutoComplete?: boolean;
    /**
     * The number of rows rendered outside the viewable area the grid renders.
     * Having a buffer means the grid will have rows ready to show as the user slowly scrolls vertically.
     * @default 10
     */
    rowBuffer?: number;
    /**
     * Set to `true` to turn on the value cache.
     * @default false
     * @initial
     * @agModule `ValueCacheModule`
     */
    valueCache?: boolean;
    /**
     * Set to `true` to configure the value cache to not expire after data updates.
     * @default false
     * @initial
     * @agModule `ValueCacheModule`
     */
    valueCacheNeverExpires?: boolean;
    /**
     * Set to `true` to allow cell expressions. Any cell value starting with `=` then runs as JavaScript, so only enable this when every value comes from a trusted source.
     * @default false
     * @initial
     */
    enableCellExpressions?: boolean;
    /**
     * Disables touch support (but does not remove the browser's efforts to simulate mouse events on touch).
     * @default false
     * @initial
     */
    suppressTouch?: boolean;
    /**
     * Set to `true` to not set focus back on the grid after a refresh. This can avoid issues where you want to keep the focus on another part of the browser.
     * @default false
     */
    suppressFocusAfterRefresh?: boolean;
    /**
     * Disables change detection.
     * @default false
     */
    suppressChangeDetection?: boolean;
    /**
     * Set this to `true` to enable debug information from the grid and related components. Will result in additional logging being output, but very useful when investigating problems.
     * @default false
     * @initial
     * @deprecated v36.3 Use `enableDevValidations({ debug: true })` instead.
     */
    debug?: boolean;

    // *** Overlays *** //
    /**
     * Show or hide the loading UI.
     * - `true`: the loading overlay is shown, or skeleton rows if `loadingRows` is enabled (Client-Side Row Model only).
     * - `false`: the loading UI is hidden.
     * - `undefined`: the grid will automatically show the loading overlay until `rowData` and `columnDefs` are provided. (Client Side Row Model only)
     * @default undefined
     */
    loading?: boolean;

    /**
     * Display skeleton rows instead of the loading overlay when `loading=true` (Client-Side Row Model only).
     * Set to `true` to display ten rows, or provide options to configure the row count.
     * This option does not start loading; set `loading=true` to show the skeleton rows.
     * @default false
     */
    loadingRows?: boolean | LoadingRowsOptions;

    /**
     * Provide a HTML string to override the default loading overlay. Supports non-empty plain text or HTML with a single root element.
     *
     * - **Prefer `overlayComponent` / `overlayComponentSelector`**
     */
    overlayLoadingTemplate?: string;
    /**
     * Provide a custom loading overlay component.
     *
     * - **Prefer `overlayComponent` / `overlayComponentSelector`**
     */
    loadingOverlayComponent?: any;
    /**
     * Customise the parameters provided to the loading overlay component.
     *
     * - **Prefer using `overlayComponentParams`**
     */
    loadingOverlayComponentParams?: any;
    /**
     * Disables the 'loading' overlay.
     * @deprecated v32 - Deprecated. Use `suppressOverlays=['loading']` or `loading=false` instead.
     * @default false
     * @initial
     */
    suppressLoadingOverlay?: boolean;

    /**
     * Provide a HTML string to override the default no-rows overlay. Supports non-empty plain text or HTML with a single root element.
     *
     * - **Prefer `overlayComponent` / `overlayComponentSelector`**
     */
    overlayNoRowsTemplate?: string;
    /**
     * Provide a custom no-rows overlay component.
     *
     * - **Prefer `overlayComponent` / `overlayComponentSelector`**
     */
    noRowsOverlayComponent?: any;
    /**
     * Customise the parameters provided to the no-rows overlay component.
     *
     * - **Prefer using `overlayComponentParams`**
     */
    noRowsOverlayComponentParams?: any;
    /**
     * Set to `true` to prevent the no-rows overlay being shown when there is no row data.
     *
     * - **Prefer `suppressOverlays=['noRows']`**
     *
     * @default false
     * @initial
     */
    suppressNoRowsOverlay?: boolean;

    /**
     * List of provided overlay names to suppress. One of `loading`, `noRows`, `noMatchingRows`, `exporting`, `fileInput`.
     */
    suppressOverlays?: OverlayType[];

    /**
     * Provide a custom overlay component to be used for all grid provided overlays (loading, no rows, no matching rows, exporting etc).
     * @initial
     */
    overlayComponent?: any;

    /**
     * Customise the parameters provided to the `overlayComponent`.
     * Provided overlays accept parameters specified on the `OverlayComponentUserParams` interface.
     * Any custom parameters can also be provided for custom overlay components.
     */
    overlayComponentParams?: any;

    /**
     * Callback to dynamically provide a custom overlay component complete with custom params based on the selector params.
     * @initial
     */
    overlayComponentSelector?: OverlaySelectorFunc<TData>;

    /**
     * Display an overlay on demand. If provided takes precedence over the grid provided overlays.
     * - name of a provided overlay, i.e `agLoadingOverlay`, `agNoRowsOverlay`, `agNoMatchingRowsOverlay`, `agExportingOverlay`
     * - component class/function.
     * - key of a custom component registered in the `components` map.
     * - `undefined` to clear.
     */
    activeOverlay?: any;

    /**
     * Custom parameters to be supplied to the `activeOverlay` component in addition to `IOverlayParams`. Updating the params will trigger a refresh of the active overlay.
     */
    activeOverlayParams?: any;

    // *** File Input *** //
    /**
     * Callback to handle files received via the file input overlay (drag-and-drop or file browser).
     * When provided, the file input overlay is shown when there is no row data.
     * Call `params.success(rowData)` to load parsed data into the grid, or `params.fail(message)` to show an error.
     * @agModule `FileInputOverlayModule`
     */
    processFileInput?: (params: ProcessFileInputParams<TData>) => void;

    // *** Pagination *** //
    /**
     * Set whether pagination is enabled.
     * @default false
     * @agModule `PaginationModule`
     */
    pagination?: boolean;
    /**
     * How many rows to load per page. If `paginationAutoPageSize` is specified, this property is ignored.
     * @default 100
     * @agModule `PaginationModule`
     */
    paginationPageSize?: number;
    /**
     * Determines if the page size selector is shown in the pagination panel or not.
     * Set to an array of values to show the page size selector with custom list of possible page sizes.
     * Set to `true` to show the page size selector with the default page sizes `[20, 50, 100]`.
     * Set to `false` to hide the page size selector.
     * @default true
     * @agModule `PaginationModule`
     */
    paginationPageSizeSelector?: number[] | boolean;
    /**
     * Set to `true` so that the number of rows to load per page is automatically adjusted by the grid so each page shows enough rows to just fill the area designated for the grid. If `false`, `paginationPageSize` is used.
     * @default false
     * @agModule `PaginationModule`
     */
    paginationAutoPageSize?: boolean;
    /**
     * Set to `true` to have pages split children of groups when using Row Grouping or detail rows with Master Detail.
     * @default false
     * @initial
     * @agModule `PaginationModule`
     */
    paginateChildRows?: boolean;
    /**
     * If `true`, the default grid controls for navigation are hidden.
     * This is useful if `pagination=true` and you want to provide your own pagination controls.
     * Otherwise, when `pagination=true` the grid automatically shows the necessary controls at the bottom so that the user can navigate through the different pages.
     * @default false
     * @agModule `PaginationModule`
     */
    suppressPaginationPanel?: boolean;
    /**
     * Controls which built-in components appear in the pagination panel and in what order.
     * Accepts an array of panel names (`'pageSize'`, `'rowSummary'`, `'pageSummary'`) or config objects.
     * Components render in the order they appear in the array. Omitted components are hidden.
     * An empty array hides the pagination panel entirely.
     * When not set, all three components render in the default order: [`pageSize`, `rowSummary`, `pageSummary`].
     * Use `{ type: 'pageSummary', suppressPageInput: true }` to render a read-only page summary.
     * @agModule `PaginationModule`
     */
    paginationPanels?: PaginationPanel[];

    // *** Pivot and Aggregation *** //
    /**
     * Set to `true` to enable pivot mode.
     * @default false
     * @agModule `PivotModule`
     */
    pivotMode?: boolean;
    /**
     * When to show the 'pivot panel' (where you drag rows to pivot) at the top. Note that the pivot panel will never show if `pivotMode` is off.
     * @default 'never'
     * @initial
     * @agModule `RowGroupingPanelModule`
     */
    pivotPanelShow?: 'always' | 'onlyWhenPivoting' | 'never';
    /**
     * The maximum number of generated columns before the grid halts execution. Upon reaching this number, the grid halts generation of columns
     * and triggers a `pivotMaxColumnsExceeded` event. `-1` for no limit.
     * @default -1
     * @agModule `PivotModule`
     */
    pivotMaxGeneratedColumns?: number;
    /**
     * If pivoting, set to the number of column group levels to expand by default, e.g. `0` for none, `1` for first level only, etc. Set to `-1` to expand everything.
     * @default 0
     * @agModule `PivotModule`
     */
    pivotDefaultExpanded?: number;
    /**
     * When set and the grid is in pivot mode, automatically calculated totals will appear within the Pivot Column Groups, in the position specified.
     * @agModule `PivotModule`
     */
    pivotColumnGroupTotals?: PivotColumnGroupTotals;
    /**
     * When set and the grid is in pivot mode, automatically calculated totals will appear for each value column in the position specified.
     * @agModule `PivotModule`
     */
    pivotRowTotals?: PivotRowTotals;
    /**
     * If `true`, the grid will not swap in the grouping column when pivoting. Useful if pivoting using Server Side Row Model or Viewport Row Model and you want full control of all columns including the group column.
     * @default false
     * @initial
     * @agModule `PivotModule`
     */
    pivotSuppressAutoColumn?: boolean;
    /**
     * When enabled, pivot column groups will appear 'fixed', without the ability to expand and collapse the column groups.
     * @default false
     * @initial
     * @agModule `PivotModule`
     */
    suppressExpandablePivotGroups?: boolean;
    /**
     * If `true`, then row group, pivot and value aggregation will be read-only from the GUI. The grid will display what values are used for each, but will not allow the user to change the selection.
     * @default false
     * @agModule `RowGroupingModule` / `PivotModule` / `TreeDataModule` / `ServerSideRowModelModule`
     */
    functionsReadOnly?: boolean;
    /**
     * A map of 'function name' to 'function' for custom aggregation functions.
     * @initial
     * @agModule `RowGroupingModule` / `PivotModule` / `TreeDataModule` / `ServerSideRowModelModule`
     */
    aggFuncs?: IAggFuncs<TData>;

    /**
     * Provide a data source to control where formulas are stored and retrieved.
     * If not supplied, formulas are read from and written to the row data.
     * @initial
     * @agModule `FormulaModule`
     */
    formulaDataSource?: FormulaDataSource;

    /**
     * Provide a data source to control where notes are stored and retrieved.
     * Can be updated to enable, disable, or replace Notes at runtime.
     * @agModule `NotesModule`
     */
    notesDataSource?: NotesDataSource | FullWidthNotesDataSource;
    /**
     * Changes how existing notes are opened.
     *  - `'hover'` - Existing notes open when hovering a noted cell or full width row.
     *  - `'click'` - Existing notes open when clicking a noted cell or full width row.
     * @default 'hover'
     * @agModule `NotesModule`
     */
    noteTrigger?: 'hover' | 'click';
    /**
     * The delay in milliseconds before a note is shown when hovering a noted cell.
     * Only applies when `noteTrigger = 'hover'`.
     * @default 180
     * @agModule `NotesModule`
     */
    noteShowDelay?: number;
    /**
     * The delay in milliseconds before a note is hidden after the pointer leaves a noted cell or note popup.
     * @default 220
     * @agModule `NotesModule`
     */
    noteHideDelay?: number;

    /**
     * A map of 'function name' to 'function' for custom functions that are used for formulas.
     * @initial
     * @agModule `FormulaModule`
     */
    formulaFuncs?: FormulaFuncs;

    /**
     * When `true`, column headers and the Columns Tool Panel won't include the `aggFunc` name, e.g. `'sum(Bank Balance)`' will just be `'Bank Balance'`.
     * @default false
     * @agModule `RowGroupingModule` / `PivotModule` / `TreeDataModule` / `ServerSideRowModelModule`
     */
    suppressAggFuncInHeader?: boolean;

    /**
     * When using aggregations, the grid will always calculate the root level aggregation value.
     * @default false
     * @agModule `RowGroupingModule` / `PivotModule` / `TreeDataModule` / `ServerSideRowModelModule`
     */
    alwaysAggregateAtRootLevel?: boolean;
    /**
     * When using change detection, only the updated column will be re-aggregated.
     * @default false
     * @agModule `RowGroupingModule` / `PivotModule` / `TreeDataModule` / `ServerSideRowModelModule`
     */
    aggregateOnlyChangedColumns?: boolean;
    /**
     * Set to `true` so that aggregations are not impacted by filtering.
     * @default false
     * @agModule `RowGroupingModule` / `PivotModule` / `TreeDataModule` / `ServerSideRowModelModule`
     */
    suppressAggFilteredOnly?: boolean;
    /**
     * Set to `true` to omit the value Column header when there is only a single value column.
     * @default false
     * @agModule `PivotModule`
     */
    removePivotHeaderRowWhenSingleValueColumn?: boolean;
    // *** Rendering *** //
    /**
     * Set to `false` to disable Row Animation which is enabled by default.
     * @default true
     */
    animateRows?: boolean;

    /**
     * Sets the duration in milliseconds of how long a cell should remain in its "flashed" state.
     * If `0`, the cell will not flash.
     * @default 500
     */
    cellFlashDuration?: number;

    /**
     * Sets the duration in milliseconds of how long the "flashed" state animation takes to fade away after the timer set by `cellFlashDuration` has completed.
     * @default 1000
     */
    cellFadeDuration?: number;

    /**
     * Set to `true` to have cells flash after data changes even when the change is due to filtering.
     * @default false
     * @initial
     */
    allowShowChangeAfterFilter?: boolean;
    /**
     * Switch between layout options: `normal`, `autoHeight`, `print`.
     * @default 'normal'
     */
    domLayout?: DomLayoutType;
    /**
     * When `true`, the order of rows and columns in the DOM are consistent with what is on screen.
     * Disables row animations.
     * @default false
     * @initial
     */
    ensureDomOrder?: boolean;
    /**
     * When `true`, enables the cell span feature allowing for the use of the `colDef.spanRows` property.
     * @default false
     * @initial
     * @agModule `CellSpanModule`
     */
    enableCellSpan?: boolean;
    /**
     * Set to `true` to operate the grid in RTL (Right to Left) mode.
     * @default false
     * @initial
     */
    enableRtl?: boolean;
    /**
     * Set to `true` so that the grid doesn't virtualise the columns. For example, if you have 100 columns, but only 10 visible due to scrolling, all 100 will always be rendered.
     * **It is not recommended to set this to `true` as it may cause performance issues.**
     * @default false
     * @initial
     */
    suppressColumnVirtualisation?: boolean;
    /**
     * By default the grid has a limit of rendering a maximum of 500 rows at once (remember the grid only renders rows you can see, so unless your display shows more than 500 rows without vertically scrolling this will never be an issue).
     * <br />**This is only relevant if you are manually setting `rowBuffer` to a high value (rendering more rows than can be seen), or `suppressRowVirtualisation` is true, or if your grid height is able to display more than 500 rows at once.**
     * @default false
     * @initial
     */
    suppressMaxRenderedRowRestriction?: boolean;
    /**
     * Set to `true` so that the grid doesn't virtualise the rows. For example, if you have 100 rows, but only 10 visible due to scrolling, all 100 will always be rendered.
     * **It is not recommended to set this to `true` as it may cause performance issues.**
     * @default false
     * @initial
     */
    suppressRowVirtualisation?: boolean;

    // *** Row Drag and Drop *** //
    /**
     * Set to `true` to enable Managed Row Dragging.
     * @default false
     * @agModule `RowDragModule`
     */
    rowDragManaged?: boolean;
    /**
     * When `true`, the grid re-evaluates the grouping hierarchy after editing a grouped column value,
     * moving the row to the correct group instantly. Also enables managed row dragging to update
     * grouped column values so rows can move between groups.
     * @default false
     * @agModule `RowGroupingModule` / `TreeDataModule`
     */
    refreshAfterGroupEdit?: boolean;
    /**
     * Used if rowDragManaged is enabled and treeData is enabled,
     * - If the row is already a group, but is not expanded, it will be expanded after rowDragInsertDelay milliseconds of dragging over it.
     * - If the row is a leaf (no children), it will be converted to a group and the row inserted into it after rowDragInsertDelay milliseconds of dragging over it.
     * @default 500
     * @agModule `RowDragModule`
     */
    rowDragInsertDelay?: number;
    /**
     * Set to `true` to suppress row dragging.
     * @default false
     */
    suppressRowDrag?: boolean;
    /**
     * Set to `true` to suppress moving rows while dragging the `rowDrag` waffle. This option highlights the position where the row will be placed and it will only move the row on mouse up.
     * @default false
     * @agModule `RowDragModule`
     */
    suppressMoveWhenRowDragging?: boolean;
    /**
     * Set to `true` to enable clicking and dragging anywhere on the row without the need for a drag handle.
     * @default false
     * @agModule `RowDragModule`
     */
    rowDragEntireRow?: boolean;
    /**
     * Set to `true` to enable dragging multiple rows at the same time.
     * @default false
     * @agModule `RowDragModule`
     */
    rowDragMultiRow?: boolean;
    /**
     * A callback that should return a string to be displayed by the `rowDragComp` while dragging a row.
     * If this callback is not set, the current cell value will be used.
     * If the `rowDragText` callback is set in the ColDef it will take precedence over this, except when
     * `rowDragEntireRow=true`.
     * @initial
     * @agModule `RowDragModule`
     */
    rowDragText?: RowDragTextFunc;
    /**
     * Provide a custom drag and drop image component.
     * @initial
     * @agModule `RowDragModule`
     */
    dragAndDropImageComponent?: any;
    /**
     * Customise the parameters provided to the Drag and Drop Image Component.
     * @agModule `RowDragModule`
     */
    dragAndDropImageComponentParams?: any;

    // *** Row Full Width *** //

    /**
     * Provide your own cell renderer component to use for full width rows.
     * See [Full Width Rows](https://www.ag-grid.com/javascript-data-grid/full-width-rows/) for framework specific implementation details.
     */
    fullWidthCellRenderer?: any;
    /**
     * Customise the parameters provided to the `fullWidthCellRenderer` component.
     */
    fullWidthCellRendererParams?: any;

    /**
     * Set to `true` to have the Full Width Rows embedded in grid's main container so they can be scrolled horizontally.
     */
    embedFullWidthRows?: boolean;

    // *** Row Grouping *** //

    /**
     * Specifies how the results of row grouping should be displayed.
     *
     *  The options are:
     *
     * - `'singleColumn'`: single group column automatically added by the grid.
     * - `'multipleColumns'`: a group column per row group is added automatically.
     * - `'groupRows'`: group rows are automatically added instead of group columns.
     * - `'custom'`: informs the grid that group columns will be provided.
     * @agModule `RowGroupingModule`
     */
    groupDisplayType?: RowGroupingDisplayType;
    /**
     * If grouping, set to the number of levels to expand by default, e.g. `0` for none, `1` for first level only, etc. Set to `-1` to expand everything.
     * @default 0
     * @agModule `RowGroupingModule` / `TreeDataModule`
     */
    groupDefaultExpanded?: number;
    /**
     * Master Detail: set to the number of levels of master rows to expand by default, e.g. `0` for none, `1` for first level only, etc. Set to `-1` to expand everything. If not set, falls back to `groupDefaultExpanded`.
     * @agModule `MasterDetailModule`
     */
    masterDefaultExpanded?: number;
    /**
     * Allows specifying the group 'auto column' if you are not happy with the default. If grouping, this column definition is included as the first column in the grid. If not grouping, this column is not included.
     * Cell tooltip properties set here (`tooltip`, `tooltipComponent`) apply to leaf rows only; group rows inherit cell tooltips from their underlying column `colDef`. `headerTooltip` continues to apply to the group column header.
     * @agModule `RowGroupingModule` / `TreeDataModule`
     */
    autoGroupColumnDef?: AutoGroupColumnDef<TData>;
    /**
     * When `true`, sorting on non-group columns does not reorder groups; only the rows within
     * each group are sorted. Group order remains the structural order set at grouping time
     * (data-insertion order, or `initialGroupOrderComparator` if configured) and is preserved
     * across filter changes and transactions. If a group column was sorted via `colDef.sort`
     * and the user later explicitly clears that sort, the structural order is restored.
     *
     * With multi-level row grouping, the order is maintained per level: a sort on a group
     * column at one level only re-orders that level's groups; sibling levels keep their
     * structural order.
     *
     * Applies to row grouping only. Has no effect on tree data, where row order is determined
     * by the tree structure.
     * @default false
     * @agModule `RowGroupingModule`
     */
    groupMaintainOrder?: boolean;
    /**
     * When `true`, if you select a group, the children of the group will also be selected.
     * @default false
     * @deprecated v32.2 Use `rowSelection.groupSelects` instead
     */
    groupSelectsChildren?: boolean;
    /**
     * If grouping, locks the group settings of a number of columns, e.g. `0` for no group locking. `1` for first group column locked, `-1` for all group columns locked.
     * @default 0
     * @initial
     * @agModule `RowGroupingModule`
     */
    groupLockGroupColumns?: number;
    /**
     * Set to determine whether filters should be applied on aggregated group values.
     * @default false
     * @agModule `RowGroupingModule`
     */
    groupAggFiltering?: boolean | IsRowFilterable<TData>;

    /**
     * When provided, an extra row group total row will be inserted into row groups at the specified position, to display
     * when the group is expanded. This row will contain the aggregate values for the group. If a callback function is
     * provided, it can be used to selectively determine which groups will have a total row added.
     * @agModule `RowGroupingModule` / `ServerSideRowModelModule`
     */
    groupTotalRow?: 'top' | 'bottom' | UseGroupTotalRow<TData>;

    /**
     * When provided, an extra grand total row will be inserted into the grid at the specified position.
     * This row displays the aggregate totals of all rows in the grid.
     * @agModule `RowGroupingModule` / `ServerSideRowModelModule`
     */
    grandTotalRow?: 'top' | 'bottom' | 'pinnedTop' | 'pinnedBottom';

    /**
     * When `true`, the grand total row is shown even when the grid has no rows to display,
     * for example when the row data is empty or all rows are filtered out.
     * @default false
     * @agModule `RowGroupingModule` / `ServerSideRowModelModule`
     */
    alwaysShowGrandTotalRow?: boolean;

    /**
     * Suppress the sticky behaviour of the total rows, can be suppressed individually by passing `'grand'` or `'group'`.
     * @agModule `RowGroupingModule` / `ServerSideRowModelModule`
     */
    suppressStickyTotalRow?: boolean | 'grand' | 'group';

    /**
     * If `true`, and showing footer, aggregate data will always be displayed at both the header and footer levels. This stops the possibly undesirable behaviour of the header details 'jumping' to the footer on expand.
     * @default false
     * @agModule `RowGroupingModule` / `PivotModule` / `TreeDataModule` / `ServerSideRowModelModule`
     */
    groupSuppressBlankHeader?: boolean;
    /**
     * If using `groupSelectsChildren`, then only the children that pass the current filter will get selected.
     * @default false
     * @deprecated v32.2 Use `rowSelection.groupSelects` instead
     */
    groupSelectsFiltered?: boolean;
    /**
     * Shows the open group in the group column for non-group rows.
     * @default false
     * @agModule `RowGroupingModule`
     */
    showOpenedGroup?: boolean;

    /**
     * Enable to display the child row in place of the group row when the group only has a single child.
     * @default false
     * @agModule `RowGroupingModule`
     */
    groupHideParentOfSingleChild?: boolean | 'leafGroupsOnly';
    /**
     * Set to `true` to collapse groups that only have one child.
     * @default false
     * @deprecated v33.0.0 - use `groupHideParentOfSingleChild` instead.
     */
    groupRemoveSingleChildren?: boolean;
    /**
     * Set to `true` to collapse lowest level groups that only have one child.
     * @default false
     * @deprecated v33.0.0 - use `groupHideParentOfSingleChild: 'leafGroupsOnly'` instead.
     */
    groupRemoveLowestSingleChildren?: boolean;
    /**
     * Set to `true` to hide parents that are open. When used with multiple columns for showing groups, it can give a more pleasing user experience.
     * @default false
     * @agModule `RowGroupingModule`
     */
    groupHideOpenParents?: boolean;
    /**
     * When using `groupDisplayType='multipleColumns'` or `groupHideOpenParents=true`, hides group columns for levels
     * that have not yet been expanded. Only the top-level group column is initially
     * visible; each subsequent level becomes visible when at least one group at the
     * preceding level is expanded. (Client Side Row Model only)
     * @default false
     * @agModule `RowGroupingModule`
     */
    groupHideColumnsUntilExpanded?: boolean;
    /**
     * Set to `true` to prevent the grid from creating a '(Blanks)' group for nodes which do not belong to a group, and display the unbalanced nodes alongside group nodes.
     * @default false
     * @agModule `RowGroupingModule`
     */
    groupAllowUnbalanced?: boolean;
    /**
     * When to show the 'row group panel' (where you drag rows to group) at the top.
     * @default 'never'
     * @agModule `RowGroupingPanelModule`
     */
    rowGroupPanelShow?: 'always' | 'onlyWhenGrouping' | 'never';
    /**
     * Provide the Cell Renderer to use when `groupDisplayType = 'groupRows'`.
     * See [Group Row Cell Renderer](https://www.ag-grid.com/javascript-data-grid/grouping-group-rows/#providing-cell-renderer) for framework specific implementation details.
     * @agModule `RowGroupingModule`
     */
    groupRowRenderer?: any;
    /**
     * Customise the parameters provided to the `groupRowRenderer` component.
     * @agModule `RowGroupingModule`
     */
    groupRowRendererParams?: any;

    /**
     * Set to `true` to enable the Grid to work with Tree Data.
     * You must also implement the `getDataPath(data)` callback.
     * @default false
     * @agModule `TreeDataModule`
     */
    treeData?: boolean;

    /**
     * The name of the field to use in a data item to retrieve the array of children nodes of a node when while using treeData=true.
     * It supports accessing nested fields using the dot notation.
     * @agModule `TreeDataModule`
     */
    treeDataChildrenField?: string;

    /**
     * The name of the field to use in a data item to find the parent node of a node when using treeData=true.
     * The tree will be constructed via relationships between nodes using this field.
     * getRowId callback need to be provided as well for this to work.
     * It supports accessing nested fields using the dot notation.
     * @agModule `TreeDataModule`
     */
    treeDataParentIdField?: string;

    /**
     * Set to `true` to suppress sort indicators and actions from the row group panel.
     * @default false
     * @agModule `RowGroupingPanelModule`
     */
    rowGroupPanelSuppressSort?: boolean;

    /**
     * Set to `true` to suppress sort indicators and actions from the pivot panel and the column tool panel pivot pills.
     * @default false
     * @agModule `RowGroupingPanelModule`
     */
    pivotPanelSuppressSort?: boolean;

    /**
     * Set to `true` prevent Group Rows from sticking to the top of the grid.
     * @default false
     * @initial
     * @agModule `RowGroupingModule` / `TreeDataModule`
     */
    suppressGroupRowsSticky?: boolean;

    /**
     * Maximum share of the viewport height that each sticky row section (top or bottom) may occupy, as a number between 0 and 1.
     * Rows that do not fit within the resulting height budget do not stick and scroll normally instead.
     * @default 0.5
     * @agModule `RowGroupingModule` / `TreeDataModule` / `ServerSideRowModelModule`
     */
    stickyRowsMaxViewportRatio?: number;

    /**
     * Custom group hierarchy components can be defined here for later use in `colDef.groupHierarchy`.
     * Each column an entry generates gets an id from its source column's id and the entry's name; an entry's `colId` is
     * not used.
     * @agModule `RowGroupingModule`
     */
    groupHierarchyConfig?: GroupHierarchyConfig;

    // *** Row Pinning *** //
    /**
     * Data to be displayed as pinned top rows in the grid.
     * @agModule `PinnedRowModule`
     */
    pinnedTopRowData?: any[];
    /**
     * Data to be displayed as pinned bottom rows in the grid.
     * @agModule `PinnedRowModule`
     */
    pinnedBottomRowData?: any[];
    /**
     * Determines whether manual row pinning is enabled via the row context menu.
     *
     * Set to `true` to allow pinning rows to top or bottom.
     * Set to `'top'` to allow pinning rows to the top only.
     * Set to `'bottom'` to allow pinning rows to the bottom only.
     * @agModule `PinnedRowModule`
     */
    enableRowPinning?: boolean | 'top' | 'bottom';
    /**
     * Return `true` if the grid should allow the row to be manually pinned.
     * Return `false` if the grid should prevent the row from being pinned
     *
     * When not defined, all rows default to pinnable.
     * @agModule `PinnedRowModule`
     */
    isRowPinnable?: IsRowPinnable<TData>;
    /**
     * Called for every row in the grid.
     *
     * Return "top", "bottom" if the row should be initially pinned to the top or bottom respectively.
     * Return `null` or `undefined` otherwise.
     * User interactions can subsequently still change the pinned state of a row.
     * @agModule `PinnedRowModule`
     */
    isRowPinned?: IsRowPinned<TData>;
    // *** Row Model *** //
    /**
     * Sets the row model type.
     * @default 'clientSide'
     * @initial
     * @agModule `ClientSideRowModelModule` / `InfiniteRowModelModule` / `ServerSideRowModelModule` / `ViewportRowModelModule`
     */
    rowModelType?: RowModelType;
    /**
     * Calls `subscribeRows` and `unsubscribeRows` as loaded rows enter and leave the view,
     * so that a server stream only sends updates for rows the user can see.
     * The grid subscribes to the rows in view when it is ready. Every row passed to `subscribeRows` is later passed
     * to `unsubscribeRows` exactly once, including when `viewSubscriptionActive` is set to `false`, the option is removed, or the grid
     * is destroyed. The handlers are read each time they are called, so changing them does not unsubscribe any rows.
     * The grand total row is passed while it is in view, and a group total row keeps its group row subscribed. Detail rows are not passed.
     * Requires `getRowId`. Supported by the Server-Side Row Model.
     * @agModule `ViewSubscriptionModule`
     */
    viewSubscription?: ViewSubscriptionOptions<TData>;
    /**
     * Set to `false` to unsubscribe every row from `viewSubscription` and stop calling its handlers, while keeping
     * them configured, to control the subscription manually. Set back to `true` to subscribe to the rows in view again.
     * @default true
     * @agModule `ViewSubscriptionModule`
     */
    viewSubscriptionActive?: boolean;

    // *** Row Model: Client-side *** //
    // changeable with impact
    /**
     * Set the data to be displayed as rows in the grid.
     * @agModule `ClientSideRowModelModule`
     */
    rowData?: TData[] | null;
    /**
     * How many milliseconds to wait before executing a batch of async transactions.
     */
    asyncTransactionWaitMillis?: number;
    /**
     * Prevents Transactions changing sort, filter, group or pivot state when transaction only contains updates.
     * @default false
     */
    suppressModelUpdateAfterUpdateTransaction?: boolean;

    // *** Row Model: Infinite / Server-side *** //
    /**
     * Provide the datasource for infinite scrolling.
     * @agModule `InfiniteRowModelModule`
     */
    datasource?: IDatasource;
    /**
     * How many extra blank rows to display to the user at the end of the dataset, which sets the vertical scroll and then allows the grid to request viewing more rows of data.
     * @default 1
     * @initial
     * @agModule `InfiniteRowModelModule`
     */
    cacheOverflowSize?: number;
    /**
     * How many extra blank rows to display to the user at the end of the dataset, which sets the vertical scroll and then allows the grid to request viewing more rows of data.
     * @default 1
     * @initial
     * @agModule `InfiniteRowModelModule`
     */
    infiniteInitialRowCount?: number;
    /**
     * Set how many loading rows to display to the user for the root level group.
     * @default 1
     * @initial
     * @agModule `ServerSideRowModelModule`
     */
    serverSideInitialRowCount?: number;

    /**
     * When `true`, the Server-side Row Model will not use a full width loading renderer, instead using the colDef `loadingCellRenderer` if present.
     * @agModule `ServerSideRowModelModule`
     */
    suppressServerSideFullWidthLoadingRow?: boolean;

    /**
     * How many rows for each block in the store, i.e. how many rows returned from the server at a time.
     * @default 100
     * @agModule `ServerSideRowModelModule` / `InfiniteRowModelModule`
     */
    cacheBlockSize?: number;
    /**
     * How many blocks to keep in the store. Default is no limit, so every requested block is kept. Use this if you have memory concerns, and blocks that were least recently viewed will be purged when the limit is hit. The grid will additionally make sure it has all the blocks needed to display what is currently visible, in case this property is set to a low value.
     * @initial
     * @agModule `ServerSideRowModelModule` / `InfiniteRowModelModule`
     */
    maxBlocksInCache?: number;
    /**
     * How many requests to hit the server with concurrently. If the max is reached, requests are queued.
     * Set to `-1` for no maximum restriction on requests.
     * @default 2
     * @initial
     * @agModule `ServerSideRowModelModule` / `InfiniteRowModelModule`
     */
    maxConcurrentDatasourceRequests?: number;
    /**
     * How many milliseconds to wait before loading a block. Useful when scrolling over many blocks, as it prevents blocks loading until scrolling has settled.
     * @initial
     * @agModule `ServerSideRowModelModule` / `InfiniteRowModelModule`
     */
    blockLoadDebounceMillis?: number;
    /**
     * When enabled, closing group rows will remove children of that row. Next time the row is opened, child rows will be read from the datasource again. This property only applies when there is Row Grouping or Tree Data.
     * @default false
     * @agModule `ServerSideRowModelModule`
     */
    purgeClosedRowNodes?: boolean;
    /**
     * Provide the `serverSideDatasource` for server side row model.
     * @agModule `ServerSideRowModelModule`
     */
    serverSideDatasource?: IServerSideDatasource;

    /**
     * When enabled, always refreshes top level groups regardless of which column was sorted. This property only applies when there is Row Grouping & sorting is handled on the server.
     * @default false
     * @agModule `ServerSideRowModelModule`
     */
    serverSideSortAllLevels?: boolean;
    /**
     * When enabled, sorts fully loaded groups in the browser instead of requesting from the server.
     * @default false
     * @agModule `ServerSideRowModelModule`
     */
    serverSideEnableClientSideSort?: boolean;
    /**
     * When enabled, only refresh groups directly impacted by a filter. This property only applies when there is Row Grouping & filtering is handled on the server.
     * @default false
     * @initial
     * @agModule `ServerSideRowModelModule`
     */
    serverSideOnlyRefreshFilteredGroups?: boolean;

    /**
     * Used to split pivot field strings for generating pivot result columns when `pivotResultFields` is provided as part of a `getRows` success.
     * @default '_'
     * @initial
     * @agModule `ServerSideRowModelModule`
     */
    serverSidePivotResultFieldSeparator?: string;

    // *** Row Model: Viewport *** //
    /**
     * To use the viewport row model you need to provide the grid with a `viewportDatasource`.
     * @agModule `ViewportRowModelModule`
     */
    viewportDatasource?: IViewportDatasource;
    /**
     * When using viewport row model, sets the page size for the viewport.
     * @initial
     * @agModule `ViewportRowModelModule`
     */
    viewportRowModelPageSize?: number;
    /**
     * When using viewport row model, sets the buffer size for the viewport.
     * @initial
     * @agModule `ViewportRowModelModule`
     */
    viewportRowModelBufferSize?: number;

    // *** Scrolling *** //
    /**
     * Use `'native'` for browser-controlled scrolling, or `'axisLocked'` to lock each wheel or single-touch gesture to its initial dominant axis.
     * Sustained wheel input strongly favouring the other axis starts a new gesture without requiring a pause.
     * Axis-locked touch scrolling uses grid-managed momentum on both axes, rather than the browser's native momentum.
     * Keyboard, API scrolling and scrollbar dragging are unaffected.
     * @default 'native'
     * @agModule `ScrollGestureModule`
     */
    scrollGestureMode?: 'native' | 'axisLocked';
    /**
     * Set to `true` to always show the horizontal scrollbar.
     * Windows and macOS let users hide scrollbars until they scroll, and depending on the browser this OS setting can take precedence over this property.
     * @default false
     */
    alwaysShowHorizontalScroll?: boolean;
    /**
     * Set to `true` to always show the vertical scrollbar.
     * Windows and macOS let users hide scrollbars until they scroll, and depending on the browser this OS setting can take precedence over this property.
     * @default false
     */
    alwaysShowVerticalScroll?: boolean;
    /**
     * Set to `true` to debounce the vertical scrollbar. Can provide smoother scrolling on slow machines.
     * @default false
     * @initial
     */
    debounceVerticalScrollbar?: boolean;
    /**
     * Set to `true` to never show the horizontal scroll. This is useful if the grid is aligned with another grid and will scroll when the other grid scrolls. (Should not be used in combination with `alwaysShowHorizontalScroll`.)
     * @default false
     */
    suppressHorizontalScroll?: boolean;
    /**
     * When `true`, the grid will not scroll to the top when new row data is provided. Use this if you don't want the default behaviour of scrolling to the top every time you load new data.
     * @default false
     */
    suppressScrollOnNewData?: boolean;
    /**
     * When `true`, the grid will not allow mousewheel / touchpad scroll when popup elements are present.
     * @default false
     */
    suppressScrollWhenPopupsAreOpen?: boolean;
    /**
     * When `true`, the grid will not use animation frames when drawing rows while scrolling. Use this if and only if the grid is working fast enough on all users machines and you want to avoid the temporarily empty rows.
     * **Note:** It is not recommended to set suppressAnimationFrame to `true` in most use cases as this can seriously degrade the user experience as all cells are rendered synchronously blocking the UI thread from scrolling.
     * @default false
     * @initial
     */
    suppressAnimationFrame?: boolean;
    /**
     * If `true`, middle clicks will result in `click` events for cells and rows. Otherwise the browser will use middle click to scroll the grid.<br />**Note:** Not all browsers fire `click` events with the middle button. Most will fire only `mousedown` and `mouseup` events, which can be used to focus a cell, but will not work to call the `onCellClicked` function.
     * @default false
     */
    suppressMiddleClickScrolls?: boolean;
    /**
     * If `true`, mouse wheel events will be passed to the browser. Useful if your grid has no vertical scrolls and you want the mouse to scroll the browser page.
     * @default false
     * @initial
     */
    suppressPreventDefaultOnMouseWheel?: boolean;
    /**
     * Tell the grid how wide in pixels the scrollbar is, which is used in grid width calculations. Set only if using non-standard browser-provided scrollbars, so the grid can use the non-standard size in its calculations.
     * @initial
     */
    scrollbarWidth?: number;

    // *** Selection *** //
    /**
     * Use the `RowSelectionOptions` object to configure row selection. The string values `'single'` and `'multiple'` are deprecated.
     * @agModule `RowSelectionModule`
     */
    rowSelection?: RowSelectionOptions<TData> | 'single' | 'multiple';
    /**
     * Configure cell selection.
     * @agModule `CellSelectionModule`
     */
    cellSelection?: boolean | CellSelectionOptions<TData>;
    /**
     * Set to `true` to allow multiple rows to be selected using single click.
     * @default false
     * @deprecated v32.2 Use `rowSelection.enableSelectionWithoutKeys` instead
     */
    rowMultiSelectWithClick?: boolean;
    /**
     * If `true`, rows will not be deselected if you hold down `Ctrl` and click the row or press `Space`.
     * @default false
     * @deprecated v32.2 Use `rowSelection.enableClickSelection` instead
     */
    suppressRowDeselection?: boolean;
    /**
     * If `true`, row selection won't happen when rows are clicked. Use when you only want checkbox selection.
     * @default false
     * @deprecated v32.2 Use `rowSelection.enableClickSelection` instead
     */
    suppressRowClickSelection?: boolean;
    /**
     * If `true`, cells won't be focusable. This means keyboard navigation will be disabled for grid cells, but remain enabled in other elements of the grid such as column headers, floating filters, tool panels.
     * @default false
     */
    suppressCellFocus?: boolean;
    /**
     * If `true`, header cells won't be focusable. This means keyboard navigation will be disabled for grid header cells, but remain enabled in other elements of the grid such as grid cells and tool panels.
     * @default false
     */
    suppressHeaderFocus?: boolean;
    /**
     * Configure the selection column, used for displaying checkboxes.
     *
     * Note that due to the nature of this column, this type is a subset of `ColDef`, which does not support several normal column features such as editing, pivoting and grouping.
     */
    selectionColumnDef?: SelectionColumnDef;

    /**
     * Configure the Row Numbers Feature.
     * @default false
     * @agModule `RowNumbersModule`
     */
    rowNumbers?: boolean | RowNumbersOptions;

    /**
     * If `true`, only a single range can be selected.
     * @default false
     * @deprecated v32.2 Use `cellSelection.suppressMultiRanges` instead
     */
    suppressMultiRangeSelection?: boolean;
    /**
     * Set to `true` to be able to select the text within cells.
     *
     * **Note:** When this is set to `true`, the clipboard service is disabled and only selected text is copied.
     * @default false
     */
    enableCellTextSelection?: boolean;
    /**
     * Set to `true` to enable Range Selection.
     * @default false
     * @deprecated v32.2 Use `cellSelection = true` instead
     * @agModule `CellSelectionModule`
     */
    enableRangeSelection?: boolean;
    /**
     * Set to `true` to enable the Range Handle.
     * @default false
     * @deprecated v32.2 Use `cellSelection.handle` instead
     */
    enableRangeHandle?: boolean;
    /**
     * Set to `true` to enable the Fill Handle.
     * @default false
     * @deprecated v32.2 Use `cellSelection.handle` instead
     */
    enableFillHandle?: boolean;
    /**
     * Set to `'x'` to force the fill handle direction to horizontal, or set to `'y'` to force the fill handle direction to vertical.
     * @default 'xy'
     * @deprecated v32.2 Use `cellSelection.handle.direction` instead
     */
    fillHandleDirection?: 'x' | 'y' | 'xy';
    /**
     * Set this to `true` to prevent cell values from being cleared when the Range Selection is reduced by the Fill Handle.
     * @default false
     * @deprecated v32.2 Use `cellSelection.suppressClearOnFillReduction` instead
     */
    suppressClearOnFillReduction?: boolean;

    // *** Sorting *** //
    /**
     * Array defining the order in which sorting occurs (if sorting is enabled). Values can be `'asc'`, `'desc'` or `null`. For example: `sortingOrder: ['asc', 'desc']`.
     * @default ['asc', 'desc', null]
     * @deprecated v33 Use `defaultColDef.sortingOrder` instead
     */
    sortingOrder?: SortDirection[];
    /**
     * Set to `true` to sort strings using locale-specific rules, so accented characters are taken into account. If this feature is turned on the sort will be slower.
     *
     * Provide an object to sort using a specific locale and collator options, such as `{ locales: 'de', options: { sensitivity: 'accent' } }`.
     * Only applies when both values are strings. Also orders the values in the Set Filter list.
     *
     * Equivalent to setting `accentedSort` on the `defaultColDef`, which is the recommended approach. Can be overridden per column with `colDef.accentedSort`.
     * @default false
     */
    accentedSort?: boolean | AccentedSortOptions;
    /**
     * Set to `true` to show the 'no sort' icon.
     * @default false
     * @deprecated v33 Use `defaultColDef.unSortIcon` instead
     */
    unSortIcon?: boolean;
    /**
     * Set to `true` to suppress multi-sort when the user shift-clicks a column header.
     * @default false
     */
    suppressMultiSort?: boolean;
    /**
     * Set to `true` to always multi-sort when the user clicks a column header, regardless of key presses.
     * @default false
     */
    alwaysMultiSort?: boolean;
    /**
     * Set to `'ctrl'` to have multi sorting by clicking work using the `Ctrl` (or `Command ⌘` for Mac) key.
     */
    multiSortKey?: 'ctrl';
    /**
     * Set to `true` to suppress sorting of un-sorted data to match original row data.
     * @default false
     */
    suppressMaintainUnsortedOrder?: boolean;

    // *** Styling *** //
    /**
     * Icons to use inside the grid instead of the grid's default icons.
     * @initial
     */
    icons?: Icons;
    /**
     * Default row height in pixels.
     * @default 25
     */
    rowHeight?: number;
    /**
     * The style properties to apply to all rows. Set to an object of key (style names) and values (style values).
     * @agModule `RowStyleModule`
     */
    rowStyle?: RowStyle;
    /**
     * CSS class(es) for all rows. Provide either a string (class name) or array of strings (array of class names).
     * @agModule `RowStyleModule`
     */
    rowClass?: string | string[];
    /**
     * Rules which can be applied to include certain CSS classes.
     * @agModule `RowStyleModule`
     */
    rowClassRules?: RowClassRules<TData>;
    /**
     * Set to `true` to not highlight rows by adding the `ag-row-hover` CSS class.
     * @default false
     */
    suppressRowHoverHighlight?: boolean;
    /**
     * Uses CSS `top` instead of CSS `transform` for positioning rows. Useful if the transform function is causing issues such as used in row spanning.
     * @default false
     * @initial
     */
    suppressRowTransform?: boolean;
    /**
     * Setting this option to false is equivalent to setting `enableContentVisibilityAuto` to true. If both are set, `enableContentVisibilityAuto` takes precedence.
     * @default true
     * @initial
     * @deprecated v36.1 use enableContentVisibilityAuto instead
     */
    suppressContentVisibilityAuto?: boolean;
    /**
     * Set to `true` to enable `content-visibility: auto` on the grid wrapper element. This improves performance by allowing the browser to skip rendering grids that are off screen. JavaScript size measurement APIs like `offsetWidth` or `getBoundingClientRect` will report zero size when the grid is off-screen. This means that APIs that need to measure the size of DOM elements, like `sizeColumnsToFit` will not work either. To ensure that `autoSizeStrategy` works, content-visibility:auto will only be applied 1000ms after rendering the first data. This can be customised with `contentVisibilityAutoDelay`
     * @default false
     * @initial
     */
    enableContentVisibilityAuto?: boolean;
    /**
     * The delay in ms between the firstDataRendered event and enabling content-visibility:auto on the grid wrapper element
     * @default 1000
     * @initial
     */
    contentVisibilityAutoDelay?: number;
    /**
     * Set to `true` to highlight columns by adding the `ag-column-hover` CSS class.
     * @default false
     * @agModule `ColumnHoverModule`
     */
    columnHoverHighlight?: boolean;

    /**
     * Provide a custom `gridId` for this instance of the grid. Value will be set on the root DOM node using the attribute `grid-id` as well as being accessible via the `gridApi.getGridId()` method.
     * @initial
     */
    gridId?: string;

    /**
     * When enabled, sorts only the rows added/updated by a transaction.
     *
     * Ignored when `postSortRows` is configured (falls back to full sort).
     * @default false
     */
    deltaSort?: boolean;

    /**
     * Specifies how tree data should be displayed.
     *
     * The options are:
     *
     * - `'auto'`: group column automatically added by the grid.
     * - `'custom'`: informs the grid that group columns will be provided.
     * @agModule `TreeDataModule`
     */
    treeDataDisplayType?: TreeDataDisplayType;

    /**
     * @initial
     */
    enableGroupEdit?: boolean;

    /**
     * Initial state for the grid. Only read once on initialization. Can be used in conjunction with `api.getState()` to save and restore grid state.
     * @initial
     * @agModule `GridStateModule`
     */
    initialState?: GridState;

    /**
     *
     * ** React only**.
     *
     * Enables fine grained control over the row rendering mechanism.
     * - `default` - recommended rendering approach.
     * - `legacy` - provided for backwards compatibility with previous versions of AG Grid (<= v33). Is susceptible to "Maximum Update Depth Exceeded" errors and so may be removed in a future version.
     * @default 'default'
     */
    renderingMode?: 'default' | 'legacy';

    /**
     * Theme to apply to the grid. Use a theme created with `staticCssTheme` to style the grid with static CSS
     * files from `ag-grid-community/css` that your application loads itself, for applications whose Content
     * Security Policy does not allow styles to be injected.
     *
     * The string "legacy" is deprecated, and opts back into the v32 style of theming
     * using the CSS files in `ag-grid-community/styles`.
     *
     * @default themeQuartz
     */
    theme?: Theme | StaticCssTheme | 'legacy';

    /**
     * If your theme uses a font that is available on Google Fonts, pass true to load it from Google's CDN.
     */
    loadThemeGoogleFonts?: boolean;

    /**
     * The CSS layer that this theme should be rendered onto. When specified,
     * grid CSS will be wrapped in a `@layer ${themeCssLayer} { ... }` block.
     *
     * NOTE: when specifying `themeCssLayer` we recommend setting
     * `themeStyleContainer` to `document.body` to ensure that the grid CSS
     * comes after your application CSS, allowing your application to set the
     * order of layers.
     *
     * @see https://developer.mozilla.org/en-US/docs/Web/CSS/@layer
     */
    themeCssLayer?: string;

    /**
     * The nonce attribute to set on style elements added to the document by
     * themes. If "foo" is passed to this property, the grid can use the Content
     * Security Policy `style-src 'nonce-foo'`, instead of the less secure
     * `style-src 'unsafe-inline'`.
     *
     * Note: CSP nonces are global to a page, where a page has multiple grids,
     * every one must have the same styleNonce set.
     */
    styleNonce?: string;

    /**
     * An element to insert style elements into when injecting styles into the
     * grid. Styles are inserted at the start of the element.
     *
     * If undefined, styles will be added to the document head for grids
     * rendered in the main document fragment, or to the grid wrapper element
     * for other grids (e.g. those rendered in a shadow DOM or detached from the
     * document).
     *
     * @initial
     */
    themeStyleContainer?: HTMLElement | (() => HTMLElement | void);

    // *****************************************************************************************************
    // If you change the callbacks on this interface, you must also update PropertyKeys to be consistent. *
    // *****************************************************************************************************

    // *** Accessories *** //
    /**
     * For customising the context menu.
     * @agModule `ContextMenuModule`
     */
    getContextMenuItems?: GetContextMenuItems<TData>;
    /**
     * For customising the main 'column header' menu.
     * @initial
     * @agModule `ColumnMenuModule`
     */
    getMainMenuItems?: GetMainMenuItems<TData>;
    /**
     * For customising the menu items shown for a column across the column menu, the Columns Tool Panel
     * right-click menu, and the Column Chooser. The `source` param indicates which surface the menu is for;
     * branch on it to target a single surface. Takes precedence over `getMainMenuItems` for the column menu.
     * @initial
     * @agModule `ColumnMenuModule` / `ColumnsToolPanelModule`
     */
    getColumnMenuItems?: GetColumnMenuItems<TData>;
    /**
     * Customise the context menu for pills in Row Group, Pivot and Values drop zones. Return `[]` to hide it.
     * By default the menu holds the applicable sort, Value Aggregation, Show Values As, Move to, move and Remove Field items,
     * which are passed as `defaultItems`.
     * Called each time a menu opens.
     * Independent of `columnMenuItems`, `getColumnMenuItems`, `mainMenuItems` and `getMainMenuItems`.
     * @agModule `RowGroupingPanelModule` / `ColumnsToolPanelModule`
     */
    getColumnDropZoneMenuItems?: GetColumnDropZoneMenuItems<TData>;
    /**
     * Allows user to process popups after they are created. Applications can use this if they want to, for example, reposition the popup.
     */
    postProcessPopup?: PostProcessPopup<TData>;

    // *** Columns *** //
    /**
     * Allows the user to process the columns being removed from the pinned section because the viewport is too small to accommodate them.
     * Returns an array of columns to be removed from the pinned areas.
     * @initial
     */
    processUnpinnedColumns?: ProcessUnpinnedColumns<TData>;

    // *** Clipboard *** //
    /**
     * Allows you to process cells for the clipboard. Handy if for example you have `Date` objects that need to have a particular format if importing into Excel.
     * @agModule `ClipboardModule`
     */
    processCellForClipboard?: ProcessCellForClipboard<TData>;
    /**
     * Allows you to process header values for the clipboard.
     * @agModule `ClipboardModule`
     */
    processHeaderForClipboard?: ProcessHeaderForClipboard<TData>;
    /**
     * Allows you to process group header values for the clipboard.
     * @agModule `ClipboardModule`
     */
    processGroupHeaderForClipboard?: ProcessGroupHeaderForClipboard<TData>;
    /**
     * Allows you to process cells from the clipboard. Handy if for example you have number fields and want to block non-numbers from getting into the grid.
     * @agModule `ClipboardModule`
     */
    processCellFromClipboard?: ProcessCellFromClipboard<TData>;
    /**
     * Allows you to get the data that would otherwise go to the clipboard. To be used when you want to control the 'copy to clipboard' operation yourself.
     * @agModule `ClipboardModule`
     */
    sendToClipboard?: SendToClipboard<TData>;
    /**
     * Allows complete control of the paste operation, including cancelling the operation (so nothing happens) or replacing the data with other data.
     * @agModule `ClipboardModule`
     */
    processDataFromClipboard?: ProcessDataFromClipboard<TData>;

    // *** Filtering *** //
    /**
     * Grid calls this method to know if an external filter is present.
     * Called exactly once every time the grid senses a filter change.
     * Should return `true` if external filtering is active, otherwise `false`.
     * If `true`, `doesExternalFilterPass` is called while filtering, otherwise it is not called.
     * Supplying a new function reference re-runs external filtering.
     * @agModule `ExternalFilterModule`
     */
    isExternalFilterPresent?: IsExternalFilterPresent<TData>;
    /**
     * Called once for each row node in the grid.
     * Should return `true` if external filter passes, otherwise `false`.
     * If `false`, the node is excluded from the final set.
     * Only runs if `isExternalFilterPresent` returns `true`.
     * Supplying a new function reference re-runs external filtering.
     * @agModule `ExternalFilterModule`
     */
    doesExternalFilterPass?: DoesExternalFilterPass<TData>;

    // *** Integrated Charts *** //
    /**
     * Callback to be used to customise the chart toolbar items.
     * @initial
     * @agModule `IntegratedChartsModule`
     */
    getChartToolbarItems?: GetChartToolbarItems<TData>;
    /**
     * Callback to enable displaying the chart in an alternative chart container.
     * @initial
     * @agModule `IntegratedChartsModule`
     */
    createChartContainer?: CreateChartContainer<TData>;

    // *** Keyboard Navigation *** //
    /**
     * Allows overriding the element that will be focused when the grid receives focus from outside elements (tabbing into the grid).
     * @returns `True` if this function should override the grid's default behavior, `False` to allow the grid's default behavior.
     */
    focusGridInnerElement?: FocusGridInnerElement<TData>;
    /**
     * Allows overriding the default behaviour for when user hits navigation (arrow) key when a header is focused. Return the next Header position to navigate to or `null` to stay on current header.
     */
    navigateToNextHeader?: NavigateToNextHeader<TData>;
    /**
     * Allows overriding the default behaviour for when user hits `Tab` key when a header is focused.
     * Return the next header position to navigate to, `true` to stay on the current header,
     * or `false` to let the browser handle the tab behaviour.
     */
    tabToNextHeader?: TabToNextHeader<TData>;
    /**
     * Allows overriding the default behaviour for when user hits navigation (arrow) key when a cell is focused. Return the next Cell position to navigate to or `null` to stay on current cell.
     */
    navigateToNextCell?: NavigateToNextCell<TData>;
    /**
     * Allows overriding the default behaviour for when user hits `Tab` key when a cell is focused.
     * Return the next cell position to navigate to, `true` to stay on the current cell,
     * or `false` to let the browser handle the tab behaviour.
     */
    tabToNextCell?: TabToNextCell<TData>;
    /**
     * Allows overriding the default behaviour when tabbing between core grid containers.
     * Return a container name, a cell position, or a header position to focus that target,
     * `true` to stay on the current focus, `false` to let the browser handle tab behaviour,
     * or `undefined` to use the grid's default behaviour.
     */
    tabToNextGridContainer?: TabToNextGridContainer<TData>;

    // *** Localisation *** //
    /**
     * A callback for localising text within the grid.
     * @initial
     * @agModule `LocaleModule`
     */
    getLocaleText?: GetLocaleText<TData>;

    // *** Miscellaneous *** //
    /**
     * Allows overriding what `document` is used. Currently used by Drag and Drop (may extend to other places in the future). Use this when you want the grid to use a different `document` than the one available on the global scope. This can happen if docking out components (something which Electron supports)
     */
    getDocument?: GetDocument;

    // *** Pagination *** //
    /**
     * Allows user to format the numbers in the pagination panel, i.e. 'row count' and 'page number' labels. This is for pagination panel only, to format numbers inside the grid's cells (i.e. your data), then use `valueFormatter` in the column definitions.
     * @initial
     * @agModule `PaginationModule`
     */
    paginationNumberFormatter?: PaginationNumberFormatter<TData>;

    // *** Row Grouping and Pivoting *** //
    /**
     * Callback to use when you need access to more then the current column for aggregation.
     * @agModule `RowGroupingModule` / `PivotModule` / `TreeDataModule` / `ServerSideRowModelModule`
     */
    getGroupRowAgg?: GetGroupRowAgg<TData>;
    /**
     * (Client-side Row Model only) Allows group rows to be open by default. For master rows use `isMasterOpenByDefault`.
     * @agModule `RowGroupingModule` / `TreeDataModule`
     */
    isGroupOpenByDefault?: IsGroupOpenByDefault<TData>;
    /**
     * (Client-side Row Model only) Master Detail: allows master rows to be open by default.
     * @agModule `MasterDetailModule`
     */
    isMasterOpenByDefault?: IsMasterOpenByDefault<TData>;
    /**
     * Controls how expand/collapse operations affect all rows and group interactions.
     * If `true`, expandAll / collapseAll applies to all rows (not just loaded ones),
     * and interacting with the group overrides the default expansion state set by `isServerSideGroupOpenByDefault`.
     * @agModule RowGroupingModule / TreeDataModule
     */
    ssrmExpandAllAffectsAllRows?: boolean;
    /**
     * Allows default sorting of groups.
     * @agModule `RowGroupingModule`
     */
    initialGroupOrderComparator?: InitialGroupOrderComparator<TData>;
    /**
     * Callback for the mutation of the generated pivot result column definitions
     * @agModule `PivotModule`
     */
    processPivotResultColDef?: ProcessPivotResultColDef<TData>;
    /**
     * Callback for the mutation of the generated pivot result column group definitions
     * @agModule `PivotModule`
     */
    processPivotResultColGroupDef?: ProcessPivotResultColGroupDef<TData>;
    /**
     * Callback to be used when working with Tree Data when `treeData = true`.
     * @initial
     * @agModule `TreeDataModule`
     */
    getDataPath?: GetDataPath<TData>;

    // *** Row Model: Server Side *** //
    /**
     * Allows setting the child count for a group row.
     * @initial
     * @agModule `ServerSideRowModelModule`
     */
    getChildCount?: GetChildCount;
    /**
     * Allows providing different params for different levels of grouping.
     * @initial
     * @agModule `ServerSideRowModelModule`
     */
    getServerSideGroupLevelParams?: GetServerSideGroupLevelParams<TData>;
    /**
     * Allows groups to be open by default.
     * @agModule `ServerSideRowModelModule`
     */
    isServerSideGroupOpenByDefault?: IsServerSideGroupOpenByDefault<TData>;
    /**
     * Allows cancelling transactions.
     * @agModule `ServerSideRowModelModule`
     */
    isApplyServerSideTransaction?: IsApplyServerSideTransaction<TData>;
    /**
     * SSRM Tree Data: Allows specifying which rows are expandable.
     * @agModule `ServerSideRowModelModule`
     */
    isServerSideGroup?: IsServerSideGroup;
    /**
     * SSRM Tree Data: Allows specifying group keys.
     * @agModule `ServerSideRowModelModule`
     */
    getServerSideGroupKey?: GetServerSideGroupKey;

    // *** Rows *** //
    /**
     * Return a business key for the node. If implemented, each row in the DOM will have an attribute `row-business-key='abc'` where `abc` is what you return as the business key.
     * This is useful for automated testing, as it provides a way for your tool to identify rows based on unique business keys.
     */
    getBusinessKeyForNode?: GetBusinessKeyForNode<TData>;

    /**
     * Provide a pure function that returns a string ID to uniquely identify a given row. This enables the grid to work optimally with data changes and updates.
     * @initial
     */
    getRowId?: GetRowIdFunc<TData>;
    /**
     * When enabled, getRowId() callback is implemented and new Row Data is set, the grid will disregard all previous rows and treat the new Row Data as new data. As a consequence, all Row State (eg selection, rendered rows) will be reset.
     * @default false
     * @agModule `ClientSideRowModelModule`
     */
    resetRowDataOnUpdate?: boolean;
    /**
     * When enabled, column definitions are generated automatically from the first row of `rowData` whenever row data is set or updated.
     * Set to `true` to use default settings, or provide an `AutoGenerateColumnDefsOptions` object to customise how values are handled.
     * @default false
     * @agModule `AutoGenerateColumnsModule`
     */
    autoGenerateColumnDefs?: boolean | AutoGenerateColumnDefsOptions;
    /**
     * Callback fired after auto-generating column definitions and before they are applied to the grid.
     * Return the final `(ColDef | ColGroupDef)[]` to use or void if only mutations of generated columnDefs are required.
     *
     * @agModule `AutoGenerateColumnsModule`
     */
    processAutoGeneratedColumnDefs?: ProcessAutoGeneratedColumnDefs<TData>;
    /**
     * Customises each copy Duplicate Column makes or grid state restores, at every column build.
     * Return the definition to use, or `undefined` to keep the copy.
     * The grid ignores the sort, row grouping, pivot, Values order, selection checkboxes, drag and
     * `calculatedExpression` it returns, and applies its `aggFunc` and `showValuesAs` only when the copy is made.
     * Copies of calculated columns are calculated columns, customised by `calculatedColumns.processColDef` instead.
     * Not supported with the Server-Side Row Model.
     * @agModule `DuplicateColumnsModule`
     */
    processDuplicateColDef?: ProcessDuplicateColDef<TData>;
    /**
     * Callback fired after the row is rendered into the DOM. Should not be used to initiate side effects.
     */
    processRowPostCreate?: ProcessRowPostCreate<TData>;
    /**
     * Callback to be used to determine which rows are selectable. By default rows are selectable, so return `false` to make a row un-selectable.
     * @deprecated v32.2 Use `rowSelection.isRowSelectable` instead
     */
    isRowSelectable?: IsRowSelectable<TData>;
    /**
     * Callback to be used with Master Detail to determine if a row should be a master row. If `false` is returned no detail row will exist for this row.
     * @agModule `MasterDetailModule`
     */
    isRowMaster?: IsRowMaster<TData>;
    /**
     * Callback to fill values instead of simply copying values or increasing number values using linear progression.
     * @deprecated v32.2 Use `cellSelection.handle.setFillValue` instead
     */
    fillOperation?: FillOperation<TData>;

    // *** Sorting *** //
    /**
     * Callback to perform additional sorting after the grid has sorted the rows.
     *
     * When configured, `deltaSort` is ignored.
     */
    postSortRows?: PostSortRows<TData>;

    // *** Styling *** //
    /**
     * Callback version of property `rowStyle` to set style for each row individually. Function should return an object of CSS values or undefined for no styles.
     * @agModule `RowStyleModule`
     */
    getRowStyle?: GetRowStyle<TData>;
    /**
     * Callback version of property `rowClass` to set class(es) for each row individually. Function should return either a string (class name), array of strings (array of class names) or undefined for no class.
     * @agModule `RowStyleModule`
     */
    getRowClass?: GetRowClass<TData>;
    /**
     * Callback version of property `rowHeight` to set height for each row individually. Function should return a positive number of pixels, or return `null`/`undefined` to use the default row height.
     */
    getRowHeight?: GetRowHeight<TData>;
    /**
     * Tells the grid if this row should be rendered as full width.
     */
    isFullWidthRow?: IsFullWidthRow<TData>;

    // **********************************************************************************************************
    // * If you change the events on this interface, you do *not* need to update PropertyKeys to be consistent, *
    // * as event callbacks are automatically generated.                                                        *
    // **********************************************************************************************************

    // *** Accessories *** //
    /**
     * The tool panel visibility has changed. Fires twice if switching between panels - once with the old panel and once with the new panel.
     */
    onToolPanelVisibleChanged?(event: ToolPanelVisibleChangedEvent<TData>): void;
    /**
     * The tool panel size has been changed.
     */
    onToolPanelSizeChanged?(event: ToolPanelSizeChangedEvent<TData>): void;
    /**
     * The column menu visibility has changed. Fires twice if switching between tabs - once with the old tab and once with the new tab.
     */
    onColumnMenuVisibleChanged?(event: ColumnMenuVisibleChangedEvent<TData>): void;
    /**
     * The context menu visibility has changed (opened or closed).
     */
    onContextMenuVisibleChanged?(event: ContextMenuVisibleChangedEvent<TData>): void;

    // *** Clipboard *** //
    /**
     * Cut operation has started.
     */
    onCutStart?(event: CutStartEvent<TData>): void;
    /**
     * Cut operation has ended.
     */
    onCutEnd?(event: CutEndEvent<TData>): void;
    /**
     * Paste operation has started.
     */
    onPasteStart?(event: PasteStartEvent<TData>): void;
    /**
     * Paste operation has ended.
     */
    onPasteEnd?(event: PasteEndEvent<TData>): void;

    // *** Export *** //
    /**
     * A CSV, Excel or PDF export has started. Not fired when the export is suppressed.
     */
    onExportStart?(event: ExportStartEvent<TData>): void;
    /**
     * A CSV, Excel or PDF export has ended, successfully or not.
     */
    onExportEnd?(event: ExportEndEvent<TData>): void;

    // *** Calculated Columns *** //
    /**
     * A calculated column has been created.
     */
    onCalculatedColumnCreated?(event: CalculatedColumnCreatedEvent<TData>): void;
    /**
     * A calculated column's title, data type, expression, group visibility or expression validation has changed.
     * Fires once per committed update, not during initialisation or Grid State restoration.
     * Live updates can contain incomplete or invalid expressions.
     */
    onCalculatedColumnChanged?(event: CalculatedColumnChangedEvent<TData>): void;
    /**
     * A calculated column expression has changed.
     * @deprecated v36.3 Use `onCalculatedColumnChanged` and check `event.changes.calculatedExpression` instead.
     */
    onCalculatedColumnExpressionChanged?(event: CalculatedColumnExpressionChangedEvent<TData>): void;
    /**
     * A calculated column has been removed.
     */
    onCalculatedColumnRemoved?(event: CalculatedColumnRemovedEvent<TData>): void;
    /**
     * A calculated column expression has changed between valid and invalid.
     */
    onCalculatedColumnValidationStateChanged?(event: CalculatedColumnValidationStateChangedEvent<TData>): void;

    // *** Columns *** //
    /**
     * A column, or group of columns, was hidden / shown.
     */
    onColumnVisible?(event: ColumnVisibleEvent<TData>): void;
    /**
     * A column, or group of columns, was pinned / unpinned.
     */
    onColumnPinned?(event: ColumnPinnedEvent<TData>): void;
    /**
     * A column or column group header name changed. Fires for edits made through the UI header-name
     * editor and for header names applied via column state (e.g. `applyColumnState`, state reset).
     * Inspect `event.source` to distinguish (`'uiColumnHeaderEdit'` for editor changes).
     */
    onColumnHeaderNameChanged?(event: ColumnHeaderNameChangedEvent<TData>): void;
    /**
     * A column was resized.
     */
    onColumnResized?(event: ColumnResizedEvent<TData>): void;
    /**
     * A column was moved.
     */
    onColumnMoved?(event: ColumnMovedEvent<TData>): void;
    /**
     * A value column was added, removed or reordered, or its aggregation function changed.
     */
    onColumnValueChanged?(event: ColumnValueChangedEvent<TData>): void;
    /**
     * The pivot mode flag was changed.
     */
    onColumnPivotModeChanged?(event: ColumnPivotModeChangedEvent<TData>): void;
    /**
     * A pivot column was added, removed or order changed.
     */
    onColumnPivotChanged?(event: ColumnPivotChangedEvent<TData>): void;
    /**
     * A column group was opened / closed.
     */
    onColumnGroupOpened?(event: ColumnGroupOpenedEvent<TData>): void;
    /**
     * User set new columns.
     */
    onNewColumnsLoaded?(event: NewColumnsLoadedEvent<TData>): void;
    /**
     * The list of grid columns changed.
     */
    onGridColumnsChanged?(event: GridColumnsChangedEvent<TData>): void;
    /**
     * The list of displayed columns changed. This can result from columns open / close, column move, pivot, group, etc.
     */
    onDisplayedColumnsChanged?(event: DisplayedColumnsChangedEvent<TData>): void;
    /**
     * The list of rendered columns changed (only columns in the visible scrolled viewport are rendered by default).
     */
    onVirtualColumnsChanged?(event: VirtualColumnsChangedEvent<TData>): void;
    /**
     * @deprecated v32.2 Either use `onDisplayedColumnsChanged` which is fired at the same time,
     * or use one of the more specific column events.
     */
    onColumnEverythingChanged?(event: ColumnEverythingChangedEvent<TData>): void;
    /**
     * Columns have been reset to their default state as reflected by the colDefs.
     */
    onColumnsReset?(event: ColumnsResetEvent<TData>): void;

    // *** Column Header *** //

    /**
     * A mouse cursor is initially moved over a column header.
     */
    onColumnHeaderMouseOver?(event: ColumnHeaderMouseOverEvent<TData>): void;

    /**
     * A mouse cursor is moved out of a column header.
     */
    onColumnHeaderMouseLeave?(event: ColumnHeaderMouseLeaveEvent<TData>): void;

    /**
     * A click is performed on a column header.
     */
    onColumnHeaderClicked?(event: ColumnHeaderClickedEvent<TData>): void;

    /**
     * A context menu action, such as right-click or context menu key press, is performed on a column header.
     */
    onColumnHeaderContextMenu?(event: ColumnHeaderContextMenuEvent<TData>): void;

    // *** Components *** //
    /**
     * Only used by Angular, React and VueJS AG Grid components (not used if doing plain JavaScript).
     * If the grid receives changes due to bound properties, this event fires after the grid has finished processing the change.
     */
    onComponentStateChanged?(event: ComponentStateChangedEvent<TData>): void;

    // *** Editing *** //
    /**
     * Cell value has changed. This occurs after the following scenarios:
     * - Editing. Will not fire if any of the following are true:
     *     new value is the same as old value;
     *     `readOnlyEdit = true`;
     *     editing was cancelled (e.g. Escape key was pressed);
     *     or new value is of the wrong cell data type for the column.
     *  - Cut.
     *  - Paste.
     *  - Cell clear (pressing Delete key).
     *  - Fill handle.
     *  - Copy range down.
     *  - Undo and redo.
     */
    onCellValueChanged?(event: CellValueChangedEvent<TData>): void;
    /**
     * Value has changed after editing. Only fires when `readOnlyEdit=true`.
     */
    onCellEditRequest?(event: CellEditRequestEvent<TData>): void;
    /**
     * A cell's value within a row has changed. This event corresponds to Full Row Editing only.
     */
    onRowValueChanged?(event: RowValueChangedEvent<TData>): void;
    /**
     * Editing a cell has started.
     */
    onCellEditingStarted?(event: CellEditingStartedEvent<TData>): void;
    /**
     * Editing a cell has stopped.
     */
    onCellEditingStopped?(event: CellEditingStoppedEvent<TData>): void;
    /**
     * Editing a row has started (when row editing is enabled). When row editing, this event will be fired once and `cellEditingStarted` will be fired for each individual cell. Only fires when doing Full Row Editing.
     */
    onRowEditingStarted?(event: RowEditingStartedEvent<TData>): void;
    /**
     * Editing a row has stopped (when row editing is enabled). When row editing, this event will be fired once and `cellEditingStopped` will be fired for each individual cell. Only fires when doing Full Row Editing.
     */
    onRowEditingStopped?(event: RowEditingStoppedEvent<TData>): void;
    /**
     * Bulk editing has started.
     */
    onBulkEditingStarted?(event: BulkEditingStartedEvent<TData>): void;
    /**
     * Bulk editing has stopped.
     */
    onBulkEditingStopped?(event: BulkEditingStoppedEvent<TData>): void;
    /**
     * Fired when the first edit is made after `api.startBatchEdit()` is called.
     * This event fires lazily — not immediately on `api.startBatchEdit()`, but on the first cell value change or editor open within the batch session.
     */
    onBatchEditingStarted?(event: BatchEditingStartedEvent<TData>): void;
    /**
     * Batch editing has stopped (when batch editing is enabled). Contains a list of edits if the batch was committed via `api.commitBatchEdit()`.
     */
    onBatchEditingStopped?(event: BatchEditingStoppedEvent<TData>): void;
    /**
     * Undo operation has started.
     */
    onUndoStarted?(event: UndoStartedEvent<TData>): void;
    /**
     * Undo operation has ended.
     */
    onUndoEnded?(event: UndoEndedEvent<TData>): void;
    /**
     * Redo operation has started.
     */
    onRedoStarted?(event: RedoStartedEvent<TData>): void;
    /**
     * Redo operation has ended.
     */
    onRedoEnded?(event: RedoEndedEvent<TData>): void;
    /**
     * Cell selection delete operation (cell clear) has started.
     */
    onCellSelectionDeleteStart?(event: CellSelectionDeleteStartEvent<TData>): void;
    /**
     * Cell selection delete operation (cell clear) has ended.
     */
    onCellSelectionDeleteEnd?(event: CellSelectionDeleteEndEvent<TData>): void;
    /**
     * Range delete operation (cell clear) has started.
     *
     * @deprecated v32.2 Use `onCellSelectionDeleteStart` instead
     */
    onRangeDeleteStart?(event: RangeDeleteStartEvent<TData>): void;
    /**
     * Range delete operation (cell clear) has ended.
     *
     * @deprecated v32.2 Use `onCellSelectionDeleteEnd` instead
     */
    onRangeDeleteEnd?(event: RangeDeleteEndEvent<TData>): void;

    /**
     * Fill operation has started.
     */
    onFillStart?(event: FillStartEvent<TData>): void;

    /**
     * Fill operation has ended.
     */
    onFillEnd?(event: FillEndEvent<TData>): void;

    // *** Filtering *** //
    /**
     * Filter has been opened.
     */
    onFilterOpened?(event: FilterOpenedEvent<TData>): void;
    /**
     * Filter has been modified and applied.
     */
    onFilterChanged?(event: FilterChangedEvent<TData>): void;
    /**
     * Filter was modified but not applied  (when using `enableFilterHandlers = false`). Used when filters have 'Apply' buttons.
     * @deprecated v37 Use `onFilterUiChanged` and `onFloatingFilterUiChanged` with `enableFilterHandlers` instead. See [Migrating to Filter Handlers](https://www.ag-grid.com/javascript-data-grid/enable-filter-handlers-migration/).
     */
    onFilterModified?(event: FilterModifiedEvent<TData>): void;
    /**
     * Filter UI was modified (when using `enableFilterHandlers = true`).
     */
    onFilterUiChanged?(event: FilterUiChangedEvent<TData>): void;
    /**
     * Floating filter UI modified (when using `enableFilterHandlers = true`).
     */
    onFloatingFilterUiChanged?(event: FloatingFilterUiChangedEvent<TData>): void;
    /**
     * Advanced Filter Builder visibility has changed (opened or closed).
     */
    onAdvancedFilterBuilderVisibleChanged?(event: AdvancedFilterBuilderVisibleChangedEvent<TData>): void;

    /**
     * Find details have changed (e.g. Find search value, active match, or updates to grid cells).
     */
    onFindChanged?(event: FindChangedEvent<TData>): void;

    // *** Integrated Charts *** //
    /**
     * A chart has been created.
     */
    onChartCreated?(event: ChartCreatedEvent<TData>): void;
    /**
     * The data range for the chart has been changed.
     */
    onChartRangeSelectionChanged?(event: ChartRangeSelectionChangedEvent<TData>): void;
    /**
     * Formatting changes have been made by users through the Customize Panel.
     */
    onChartOptionsChanged?(event: ChartOptionsChangedEvent<TData>): void;
    /**
     * A chart has been destroyed.
     */
    onChartDestroyed?(event: ChartDestroyedEvent<TData>): void;

    // *** Keyboard Navigation *** //
    /**
     * DOM event `keyDown` happened on a cell.
     */
    onCellKeyDown?(event: CellKeyDownEvent<TData> | FullWidthCellKeyDownEvent<TData>): void;

    // *** Miscellaneous *** //
    /**
     * The grid has initialised and is ready for most api calls, but may not be fully rendered yet  */
    onGridReady?(event: GridReadyEvent<TData>): void;
    /**
     * Invoked immediately before the grid is destroyed. This is useful for cleanup logic that needs to run before the grid is torn down.
     */
    onGridPreDestroyed?(event: GridPreDestroyedEvent<TData>): void;
    /**
     * Fired the first time data is rendered into the grid. Use this event if you want to auto resize columns based on their contents */
    onFirstDataRendered?(event: FirstDataRenderedEvent<TData>): void;
    /**
     * The size of the grid `div` has changed. In other words, the grid was resized.
     */
    onGridSizeChanged?(event: GridSizeChangedEvent<TData>): void;
    /**
     * Displayed rows have changed. Triggered after sort, filter or tree expand / collapse events.
     */
    onModelUpdated?(event: ModelUpdatedEvent<TData>): void;
    /**
     * A row was removed from the DOM, for any reason. Use to clean up resources (if any) used by the row.
     * A rendered row is not always in view, as the grid also renders rows in the row buffer. To subscribe to updates for the rows in view only, use `viewSubscription`.
     */
    onVirtualRowRemoved?(event: VirtualRowRemovedEvent<TData>): void;
    /**
     * Which rows are rendered in the DOM has changed.
     */
    onViewportChanged?(event: ViewportChangedEvent<TData>): void;
    /**
     * The body was scrolled horizontally or vertically.
     */
    onBodyScroll?(event: BodyScrollEvent<TData>): void;
    /**
     * Main body of the grid has stopped scrolling, either horizontally or vertically.
     */
    onBodyScrollEnd?(event: BodyScrollEndEvent<TData>): void;
    /**
     * When dragging starts. This could be any action that uses the grid's Drag and Drop service, e.g. Column Moving, Column Resizing, Range Selection, Fill Handle, etc.
     */
    onDragStarted?(event: DragStartedEvent<TData>): void;
    /**
     * When dragging stops. This could be any action that uses the grid's Drag and Drop service, e.g. Column Moving, Column Resizing, Range Selection, Fill Handle, etc.
     */
    onDragStopped?(event: DragStoppedEvent<TData>): void;

    /**
     * When dragging is cancelled stops. This is caused by pressing `Escape` while dragging elements within the grid that uses the grid's Drag and Drop service, e.g. Column Moving, Column Resizing, Range Selection, Fill Handle, etc.
     */
    onDragCancelled?(event: DragCancelledEvent<TData>): void;

    /**
     * Grid state has been updated.
     */
    onStateUpdated?(event: StateUpdatedEvent<TData>): void;

    /**
     * A development-time diagnostic - an error, warning or deprecation - was raised. Fires for every
     * diagnostic, whether or not it is also shown in the validation overlay or thrown by `throwOn`,
     * so tooling can react to it programmatically. Diagnostics raised before the grid is created
     * (e.g. a missing row model module) are reported to the console only, as no grid exists to
     * receive them.
     * @agModule `ValidationModule`
     */
    onIssueRaised?(event: IssueRaisedEvent<TData>): void;

    // *** Pagination *** //
    /**
     * Triggered every time the paging state changes. Some of the most common scenarios for this event to be triggered are:
     *
     *  - The page size changes.
     *  - The current shown page is changed.
     *  - New data is loaded onto the grid.
     */
    onPaginationChanged?(event: PaginationChangedEvent<TData>): void;

    // *** Row Drag and Drop *** //
    /**
     * A drag has started, or dragging was already started and the mouse has re-entered the grid having previously left the grid.
     */
    onRowDragEnter?(event: RowDragEnterEvent<TData>): void;
    /**
     * The mouse has moved while dragging.
     */
    onRowDragMove?(event: RowDragMoveEvent<TData>): void;
    /**
     * The mouse has left the grid while dragging.
     */
    onRowDragLeave?(event: RowDragLeaveEvent<TData>): void;
    /**
     * The drag has finished over the grid.
     */
    onRowDragEnd?(event: RowDragEndEvent<TData>): void;

    /**
     * The drag has been cancelled over the grid.
     */
    onRowDragCancel?(event: RowDragCancelEvent<TData>): void;

    /**
     * Called by drag and drop when rows are dragged over another row to conditionally prevent dropping the dragged row on the hovered row.
     * The user can cancel the drop by returning `false` or customize the operation by returning a `IsRowValidDropPositionResult`.
     * @agModule `RowDragModule`
     */
    isRowValidDropPosition?: IsRowValidDropPositionCallback<TData>;

    /**
     * The row resize has started (Row Numbers Feature)
     */
    onRowResizeStarted?(event: RowResizeStartedEvent<TData>): void;

    /**
     * The row resize has ended (Row Numbers Feature)
     */
    onRowResizeEnded?(event: RowResizeEndedEvent<TData>): void;

    // *** Row Grouping *** //
    /**
     * A row group column was added, removed or reordered.
     */
    onColumnRowGroupChanged?(event: ColumnRowGroupChangedEvent<TData>): void;
    /**
     * A row group was opened or closed.
     */
    onRowGroupOpened?(event: RowGroupOpenedEvent<TData>): void;
    /**
     * Fired when calling either of the API methods `expandAll()` or `collapseAll()`.
     */
    onExpandOrCollapseAll?(event: ExpandOrCollapseAllEvent<TData>): void;
    /**
     * Exceeded the `pivotMaxGeneratedColumns` limit when generating columns.
     */
    onPivotMaxColumnsExceeded?(event: PivotMaxColumnsExceededEvent<TData>): void;

    // *** Row Pinning *** //
    /**
     * The client has set new pinned row data into the grid.
     */
    onPinnedRowDataChanged?(event: PinnedRowDataChangedEvent<TData>): void;
    /**
     * A row has been pinned to top or bottom, or unpinned.
     */
    onPinnedRowsChanged?(event: PinnedRowsChangedEvent<TData>): void;

    // *** Row Model: Client Side *** //
    /**
     * Client-Side Row Model only. The client has updated data for the grid by either a) setting new Row Data or b) Applying a Row Transaction.
     */
    onRowDataUpdated?(event: RowDataUpdatedEvent<TData>): void;
    /**
     * Async transactions have been applied. Contains a list of all transaction results.
     */
    onAsyncTransactionsFlushed?(event: AsyncTransactionsFlushedEvent<TData>): void;

    // *** Row Model: Server Side ***//
    /**
     * A server side store has finished refreshing.
     */
    onStoreRefreshed?(event: StoreRefreshedEvent<TData>): void;

    // *** Selection *** //
    /**
     * Header is focused.
     */
    onHeaderFocused?(event: HeaderFocusedEvent<TData>): void;
    /**
     * Cell is clicked.
     */
    onCellClicked?(event: CellClickedEvent<TData>): void;
    /**
     * Cell is double clicked.
     */
    onCellDoubleClicked?(event: CellDoubleClickedEvent<TData>): void;
    /**
     * Cell is focused.
     */
    onCellFocused?(event: CellFocusedEvent<TData>): void;
    /**
     * Mouse entered cell.
     */
    onCellMouseOver?(event: CellMouseOverEvent<TData>): void;
    /**
     * Mouse left cell.
     */
    onCellMouseOut?(event: CellMouseOutEvent<TData>): void;
    /**
     * Mouse down on cell.
     */
    onCellMouseDown?(event: CellMouseDownEvent<TData>): void;
    /**
     * Row is clicked.
     */
    onRowClicked?(event: RowClickedEvent<TData>): void;
    /**
     * Row is double clicked.
     */
    onRowDoubleClicked?(event: RowDoubleClickedEvent<TData>): void;
    /**
     * Row is selected or deselected. The event contains the node in question, so call the node's `isSelected()` method to see if it was just selected or deselected.
     */
    onRowSelected?(event: RowSelectedEvent<TData>): void;
    /**
     * Row selection is changed. Use the `selectedNodes` field to get the list of selected nodes at the time of the event. When using the SSRM, `selectedNodes` will be `null`
     * when selecting all nodes. Instead, refer to the `serverSideState` field.
     */
    onSelectionChanged?(event: SelectionChangedEvent<TData>): void;
    /**
     * Cell is right clicked.
     */
    onCellContextMenu?(event: CellContextMenuEvent<TData>): void;
    /**
     * A change to range selection has occurred.
     *
     * @deprecated v32.2 Use `onCellSelectionChanged` instead
     */
    onRangeSelectionChanged?(event: RangeSelectionChangedEvent<TData>): void;
    /**
     * A change to cell selection has occurred.
     */
    onCellSelectionChanged?(event: CellSelectionChangedEvent<TData>): void;

    /**
     * A tooltip has been displayed */
    onTooltipShow?(event?: TooltipShowEvent<TData>): void;
    /**
     * A tooltip was hidden */
    onTooltipHide?(event?: TooltipHideEvent<TData>): void;

    // *** Sorting *** //
    /**
     * Sort has changed. The grid also listens for this and updates the model.
     */
    onSortChanged?(event: SortChangedEvent<TData>): void;
}

/**
 * Map of locale key to localized value
 */
export type LocaleText = { [key: string]: string };
/**
 * Map of custom chart themes
 */
export type CustomChartThemes = { [name: string]: AgChartTheme };
/**
 * Map of custom components keyed by string
 */
export type Components = { [p: string]: any };

export type RowGroupingDisplayType = 'singleColumn' | 'multipleColumns' | 'groupRows' | 'custom';
export type TreeDataDisplayType = 'auto' | 'custom';

export type GetDataPath<TData = any> = (data: TData) => string[];

export type IsServerSideGroup = (dataItem: any) => boolean;

export type IsRowFilterable<TData = any, TContext = any> = (
    params: GetGroupAggFilteringParams<TData, TContext>
) => boolean;

export type UseGroupFooter<TData = any, TContext = any> = (
    params: GetGroupIncludeFooterParams<TData, TContext>
) => boolean;

export type UseGroupTotalRow<TData = any, TContext = any> = (
    params: GetGroupIncludeTotalRowParams<TData, TContext>
) => 'top' | 'bottom' | undefined;

export type IsApplyServerSideTransaction<TData = any, TContext = any> = (
    params: IsApplyServerSideTransactionParams<TData, TContext>
) => boolean;
export type GetServerSideGroupKey = (dataItem: any) => string;

export type IsRowMaster<TData = any> = (dataItem: TData) => boolean;

export type IsRowSelectable<TData = any> = (node: IRowNode<TData>) => boolean;

export type IsRowPinnable<TData = any> = (node: IRowNode<TData>) => boolean;

export type IsRowPinned<TData = any> = (node: IRowNode<TData>) => RowPinnedType;

export interface RowClassRules<TData = any, TContext = any> {
    [cssClassName: string]: ((params: RowClassParams<TData, TContext>) => boolean) | string;
}

export interface RowStyle {
    [cssProperty: string]: string | number;
}

export type GetRowStyle<TData = any, TContext = any> = (
    params: RowClassParams<TData, TContext>
) => RowStyle | undefined;
export type GetRowClass<TData = any, TContext = any> = (
    params: RowClassParams<TData, TContext>
) => string | string[] | undefined;
export interface RowClassParams<TData = any, TContext = any> extends AgGridCommon<TData, TContext> {
    /**
     * The data associated with this row from rowData. Data is `undefined` for row groups.
     */
    data: TData | undefined;
    /**
     * The RowNode associated with this row */
    node: IRowNode<TData>;
    /**
     * The index of the row */
    rowIndex: number;
}

type MenuCallbackReturn<TMenuItem extends string, TData = any, TContext = any> = (
    TMenuItem | MenuItemDef<TData, TContext>
)[];

export type GetContextMenuItems<TData = any, TContext = any> = (
    params: GetContextMenuItemsParams<TData, TContext>
) =>
    | MenuCallbackReturn<DefaultMenuItem, TData, TContext>
    | Promise<MenuCallbackReturn<DefaultMenuItem, TData, TContext>>;

export type GetFullRowEditValidationErrors = (params: FullRowEditValidationParams) => string[] | null;

export type GetChartToolbarItems<TData = any, TContext = any> = (
    params: GetChartToolbarItemsParams<TData, TContext>
) => ChartToolbarMenuItemOptions[];

export type GetMainMenuItems<TData = any, TContext = any> = (
    params: GetMainMenuItemsParams<TData, TContext>
) => MenuCallbackReturn<DefaultMenuItem, TData, TContext>;

export type GetColumnMenuItems<TData = any, TContext = any> = (
    params: GetColumnMenuItemsParams<TData, TContext>
) => MenuCallbackReturn<DefaultColumnMenuItem, TData, TContext>;

export type GetColumnDropZoneMenuItems<TData = any, TContext = any> = (
    params: GetColumnDropZoneMenuItemsParams<TData, TContext>
) => MenuCallbackReturn<DefaultColumnDropZoneMenuItem, TData, TContext>;

export type GetChartMenuItems<TData = any, TContext = any> = (
    params: GetChartMenuItemsParams<TData, TContext>
) => MenuCallbackReturn<DefaultChartMenuItem, TData, TContext>;

export type GetRowNodeIdFunc<TData = any> = (data: TData) => string;

export type GetRowIdFunc<TData = any, TContext = any> = (params: GetRowIdParams<TData, TContext>) => string;

export interface ChartRef {
    /**
     * The id of the created chart.
     */
    chartId: string;
    /**
     * The chart instance that is produced by AG Charts which can be used to interact with the chart directly.
     */
    chart: any;
    /**
     * The chart DOM element, which the application is responsible for placing into the DOM.
     */
    chartElement: HTMLElement;
    /**
     * The application is responsible for calling this when the chart is no longer needed.
     */
    destroyChart: () => void;
    /**
     * Focuses the chart.
     * If opening the dialog via the API, the chart is not focused by default, and this method can be used.
     */
    focusChart: () => void;
    /**
     * If opening the chart in a dialog, sets the maximized status of the dialog, else does nothing.
     */
    setMaximized: (maximized: boolean) => void;
}

export type CreateChartContainer<TData = any, TContext = any> = (params: ChartRefParams<TData, TContext>) => void;
export interface ChartRefParams<TData = any, TContext = any> extends AgGridCommon<TData, TContext>, ChartRef {}

export type GetDocument = () => Document;

export type LoadingCellRendererSelectorFunc<TData = any, TValue = any, TContext = any> = (
    params: ILoadingCellRendererParams<TData, TValue, TContext>
) => LoadingCellRendererSelectorResult | undefined;
export interface LoadingCellRendererSelectorResult {
    /**
     * Equivalent of setting `loadingCellRenderer` */
    component?: any;
    /**
     * Equivalent of setting `loadingCellRendererParams` */
    params?: any;
}

export interface LoadingRowsOptions {
    /**
     * Number of skeleton rows displayed while loading.
     * @default 10
     */
    rowCount?: number;
}

export type DomLayoutType = 'normal' | 'autoHeight' | 'print';

/** Cell selection options */
export interface CellSelectionOptions<TData = any, TContext = any> {
    /**
     * If `true`, only a single range can be selected
     * @default false
     */
    suppressMultiRanges?: boolean;
    /**
     * If `true` the header of cells containing ranges will be highlighted.
     * @default false
     */
    enableHeaderHighlight?: boolean;
    /**
     * If `true`, allows selection of a column of cells when clicking the column header.
     * @default false
     */
    enableColumnSelection?: boolean;
    /**
     * Determine the selection handle behaviour. Can be used to configure the range handle and the fill handle.
     */
    handle?: RangeHandleOptions | FillHandleOptions<TData, TContext>;
}

/**
 * Configuration options for the range handle
 */
export interface RangeHandleOptions {
    mode: 'range';
}

/**
 * Configuration options for the fill handle
 */
export interface FillHandleOptions<TData = any, TContext = any> {
    mode: 'fill';
    /**
     * Set this to `true` to prevent cell values from being cleared when the Range Selection is reduced by the Fill Handle.
     * @default false
     */
    suppressClearOnFillReduction?: boolean;
    /**
     * Set to `'x'` to force the fill handle direction to horizontal, or set to `'y'` to force the fill handle direction to vertical.
     * @default 'xy'
     */
    direction?: 'x' | 'y' | 'xy';
    /**
     * Callback to fill values instead of simply copying values or increasing number values using linear progression.
     */
    setFillValue?: SetFillValueCallback<TData, TContext>;
}

export type RowSelectionOptions<TData = any, TValue = any, TContext = any> =
    SingleRowSelectionOptions<TData, TValue, TContext> | MultiRowSelectionOptions<TData, TValue, TContext>;

interface CommonRowSelectionOptions<TData = any, TValue = any, TContext = any> {
    /**
     * Modifies the selection behaviour when clicking a row, or pressing Space on a cell without a selection checkbox.
     *
     * Choosing `'enableSelection'` allows selection of a row by clicking the row itself.
     * Choosing `'enableDeselection'` allows deselection of a row by CTRL-clicking it, or by clicking it when it is the only selected row.
     * Choosing `true` allows both selection and deselection of a row by clicking.
     * Choosing `false` prevents rows from being selected or deselected by clicking.
     *
     * @default false
     */
    enableClickSelection?: boolean | 'enableDeselection' | 'enableSelection';
    /**
     * Set to `true` or return `true` from the callback to render a selection checkbox.
     * @default true
     */
    checkboxes?: boolean | CheckboxSelectionCallback<TData, TValue, TContext>;
    /**
     * Configure where checkboxes are displayed.
     *
     * Choosing `'selectionColumn'` displays checkboxes in a dedicated selection column. Choosing `'autoGroupColumn'`
     * displays checkboxes in the autoGroupColumn. This applies to row checkboxes and header checkboxes.
     *
     * @default 'selectionColumn'
     */
    checkboxLocation?: CheckboxLocation;
    /**
     * Set to `true` to hide a disabled checkbox when row is not selectable and checkboxes are enabled.
     * @default false
     */
    hideDisabledCheckboxes?: boolean;
    /**
     * Callback to be used to determine which rows are selectable. By default rows are selectable, so return `false` to make a row non-selectable.
     * The grand total row (`footer` is `true`) is passed too, except to the Client-Side Row Model with `groupSelects`
     * set to `'descendants'` or `'filteredDescendants'`. With the Client-Side Row Model it has no `data`.
     */
    isRowSelectable?: IsRowSelectable<TData>;
    /**
     * When enabled and a row is selected, the copy action should copy the entire row, rather than just the focused cell
     * @default false
     */
    copySelectedRows?: boolean;
    /**
     * Set to `true` to allow (possibly multiple) rows to be selected and deselected using single click or touch.
     * @default false
     */
    enableSelectionWithoutKeys?: boolean;
    /**
     * Determines the selection behaviour of master rows with respect to their detail cells.
     *
     * When set to `'self'`, selecting the master row has no effect on the selection state of the detail row.
     * When set to `'detail'`, selecting the master row behaves the same as the header checkbox of the detail grid.
     *
     * @default 'self'
     */
    masterSelects?: 'self' | 'detail';
}

/**
 * Determines selection behaviour when only a single row can be selected at a time
 */
export interface SingleRowSelectionOptions<TData = any, TValue = any, TContext = any> extends CommonRowSelectionOptions<
    TData,
    TValue,
    TContext
> {
    mode: 'singleRow';
}

/**
 * Determines selection behaviour when multiple rows can be selected at once.
 */
export interface MultiRowSelectionOptions<TData = any, TValue = any, TContext = any> extends CommonRowSelectionOptions<
    TData,
    TValue,
    TContext
> {
    mode: 'multiRow';
    /**
     * Determine group selection behaviour
     * @default 'self'
     */
    groupSelects?: GroupSelectionMode;
    /**
     * Determines how "select all" behaviour works. This controls header checkbox selection.
     * @default 'all'
     */
    selectAll?: SelectAllMode;
    /**
     * If `true` a 'select all' checkbox will be put into the header.
     * @default true
     */
    headerCheckbox?: boolean;
    /**
     * If `true`, using CTRL+A will select all rows when [Cell Selection](./cell-selection) is enabled
     * @default false
     */
    ctrlASelectsRows?: boolean;
}

/**
 * Configuration for the `autoGroupColumnDef` property. Equivalent to `ColDef` but without the `colId` as this is
 * defined by the grid. `hide` and `initialHide` are ignored: the grid decides when its group columns show. */
export type AutoGroupColumnDef<TData = any, TValue = any> = Omit<ColDef<TData, TValue>, 'colId'>;

/** Subset of ColDef allowing for customisation of the Selection column, currently used for checkbox selection */
export type SelectionColumnDef = Pick<
    ColDef,
    | 'icons'
    | 'suppressNavigable'
    | 'suppressKeyboardEvent'
    | 'contextMenuItems'
    | 'context'
    | 'comparator'
    | 'onCellClicked'
    | 'onCellContextMenu'
    | 'onCellDoubleClicked'
    | 'onCellValueChanged'
    | 'headerTooltip'
    | 'headerTooltipValueGetter'
    | 'headerStyle'
    | 'headerClass'
    | 'headerComponent'
    | 'headerComponentParams'
    | 'headerName'
    | 'headerValueGetter'
    | 'mainMenuItems'
    | 'columnMenuItems'
    | 'suppressHeaderContextMenu'
    | 'suppressHeaderMenuButton'
    | 'suppressHeaderKeyboardEvent'
    | 'pinned'
    | 'lockPinned'
    | 'lockPosition'
    | 'initialPinned'
    | 'cellAriaRole'
    | 'cellStyle'
    | 'cellClass'
    | 'cellClassRules'
    | 'cellRenderer'
    | 'cellRendererParams'
    | 'cellRendererSelector'
    | 'rowDrag'
    | 'rowDragText'
    | 'dndSource'
    | 'dndSourceOnRowDrag'
    | 'sortable'
    | 'sort'
    | 'initialSort'
    | 'sortIndex'
    | 'initialSortIndex'
    | 'sortingOrder'
    | 'unSortIcon'
    | 'tooltip'
    | 'tooltipField'
    | 'tooltipValueGetter'
    | 'tooltipComponent'
    | 'tooltipComponentParams'
    | 'tooltipComponentSelector'
    | 'width'
    | 'initialWidth'
    | 'maxWidth'
    | 'minWidth'
    | 'flex'
    | 'initialFlex'
    | 'resizable'
    | 'suppressSizeToFit'
    | 'suppressAutoSize'
    | 'suppressMovable'
>;

/**
 * Determines the behaviour when selecting a group row.
 *
 * - When `'self'`, selects only the group row itself.
 * - When `'descendants'`, selecting a group row selects all its child rows.
 * - When `'filteredDescendants'`, selecting a group row selects all child rows that satisfy the currently active filter.
 */
export type GroupSelectionMode = 'self' | 'descendants' | 'filteredDescendants';

/**
 * Determines how "select all" behaviour works.
 *
 * - When `'all'`, selects all rows, regardless of filter and pagination settings.
 * - When `'filtered'`, selects all rows that satisfy the currently active filter.
 * - When `'currentPage'`, selects all rows that satisfy the currently active filter on the current page.
 */
export type SelectAllMode = 'all' | 'filtered' | 'currentPage';

export type RowSelectionMode = RowSelectionOptions['mode'];

export type CheckboxLocation = 'selectionColumn' | 'autoGroupColumn';

export type MasterSelectionMode = NonNullable<CommonRowSelectionOptions['masterSelects']>;

export type AgPublicEventHandlerType = `on${Capitalize<AgPublicEventType>}` & keyof GridOptions;

export type ProcessPivotResultColDef<TData = any, TValue = any> = (colDef: ColDef<TData, TValue>) => void;
export type ProcessPivotResultColGroupDef<TData = any> = (colDef: ColGroupDef<TData>) => void;

export interface ProcessDuplicateColDefParams<TData = any, TContext = any> extends AgGridCommon<TData, TContext> {
    /** The copy's definition, made from the one its source column declares, with the aggregation and Show Values As
     *  a copy made from the menu starts with: a new shallow copy on every call. */
    colDef: ColDef<TData>;
    /** The column the copy was made from, or `null` when the copy shows `#REF!` or that column is not in the grid. */
    sourceColumn: Column | null;
}
export type ProcessDuplicateColDef<TData = any, TContext = any> = (
    params: ProcessDuplicateColDefParams<TData, TContext>
) => ColDef<TData> | undefined;

export interface AutoGenerateColumnDefsOptions {
    /** How to handle plain-object values. `'group'` recurses into the object and creates a column group, `'flatten'` recurses and creates flat leaf columns using dotted field paths, `'skip'` ignores the field entirely.
     * @default 'group'
     */
    objectValues?: 'group' | 'flatten' | 'skip';
    /** How to handle array values. `'primitives'` creates a leaf column only when the first element is a primitive value, `'include'` creates a leaf column for all arrays, `'skip'` ignores them.
     * @default 'primitives'
     */
    arrayValues?: 'primitives' | 'include' | 'skip';
    /** How to handle `null` and `undefined` values. `'include'` creates a leaf column, `'skip'` ignores them.
     * @default 'include'
     */
    nullishValues?: 'include' | 'skip';
}

export interface ProcessAutoGeneratedColumnDefsParams<TData = any, TContext = any> extends AgGridCommon<
    TData,
    TContext
> {
    /**
     * The generated column definitions.
     * May include `ColGroupDef` entries when row data contains nested objects. Use the `forEachColDef` helper function to iterate safely over all leaf columns only.  */
    columnDefs: (ColDef | ColGroupDef)[];
    /** Row data that the columns were generated from */
    rowData: TData[];
}
export type ProcessAutoGeneratedColumnDefs<TData = any, TContext = any> = (
    params: ProcessAutoGeneratedColumnDefsParams<TData, TContext>
) => (ColDef | ColGroupDef)[] | void;

export interface PageSummaryPanelParams {
    type: 'pageSummary';
    suppressPageInput?: boolean;
}

export interface PageSizePanelParams {
    type: 'pageSize';
    /** Panel-level page size. Takes precedence over the grid-level `paginationPageSize` option. */
    paginationPageSize?: number;
    /** Panel-level page size selector. Takes precedence over the grid-level `paginationPageSizeSelector` option. */
    paginationPageSizeSelector?: number[] | boolean;
}

export interface RowSummaryPanelParams {
    type: 'rowSummary';
}

export interface PageNumbersPanelParams {
    type: 'pageNumbers';
}

export type PaginationPanelParams =
    PageSummaryPanelParams | PageSizePanelParams | RowSummaryPanelParams | PageNumbersPanelParams;

export type PaginationPanel = 'pageSize' | 'rowSummary' | 'pageSummary' | 'pageNumbers' | PaginationPanelParams;

export type PivotColumnGroupTotals = 'before' | 'after';
export type PivotRowTotals = 'before' | 'after';
