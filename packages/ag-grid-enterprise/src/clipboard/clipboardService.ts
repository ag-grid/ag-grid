import {
    _exists,
    _getActiveDomElement,
    _getDeepActiveElement,
    _getDocument,
    _isNothingFocused,
    _last,
    _removeFromArray,
} from 'ag-stack';

import type {
    AgColumn,
    CellPosition,
    CellRange,
    ChangedPath,
    GridCtrl,
    GridOptions,
    IClientSideRowModel,
    IClipboardCopyParams,
    IClipboardCopyRowsParams,
    IClipboardService,
    IRangeService,
    InternalCsvExportParams,
    NamedBean,
    ProcessCellForExportParams,
    ProcessRowGroupForExportParams,
    RowNode,
    RowPosition,
    WithoutGridCommon,
} from 'ag-grid-community';
import {
    BeanStub,
    _createCellId,
    _forEachChangedGroupDepthFirst,
    _getRowBelow,
    _getRowNode,
    _isClientSideRowModel,
    _isSameRow,
    isColumnSelectionCol,
    isSpecialCol,
} from 'ag-grid-community';

import { getDateCopyText, parseLosslessDateText } from './clipboardDate';

type RowCallback = (gridRow: RowPosition, rowNode: RowNode, range: CellRange, rangeIndex: number) => void;

type RangeCallback = (callRange: CellRange) => void;

type CellsToFlashType = { [key: string]: boolean };
type DataForCellRangesType = { data: string; cellsToFlash: CellsToFlashType };
type ClipboardWithUnsanitizedRead = Clipboard & {
    read(options: { unsanitized: string[] }): Promise<ClipboardItems>;
};
type ClipboardReadResult = { data?: string; html?: string; htmlReadFailed?: boolean };

// Matches value in changeDetectionService
const SOURCE_PASTE = 'paste';
const EXPORT_TYPE_DRAG_COPY = 'dragCopy';
const EXPORT_TYPE_CLIPBOARD = 'clipboard';

// Skips a tag's attributes, including quoted values that contain `>`.
const HTML_TAG_ATTRIBUTES = `(?:[^>"']|"[^"]*"|'[^']*')*`;
const HTML_TAG_NAME_REGEX = /<(\/?)([a-z][\w:-]*)/iy;
const HTML_BODY_OPEN_REGEX = /<body\b/gi;
const HTML_BODY_CLOSE_REGEX = /<\/body\s*>/gi;
const HTML_TABLE_OPEN_REGEX = /<table\b/gi;
const HTML_TABLE_CLOSE_REGEX = /<\/table\s*>/gi;

/** Index just past the `>` ending a tag whose attributes start at `from`, skipping quoted values; -1 when unterminated. */
function findHtmlTagEnd(html: string, from: number): number {
    for (let i = from, len = html.length; i < len; ++i) {
        const ch = html[i];
        if (ch === '>') {
            return i + 1;
        }
        if (ch === '"' || ch === "'") {
            i = html.indexOf(ch, i + 1);
            if (i < 0) {
                return -1;
            }
        }
    }
    return -1;
}

/**
 * The first element opened by `openRegex` and closed by the nearest following `closeRegex` match, or null when that
 * opening tag is malformed or never closed. Scans forward once, so it stays linear on malformed or hostile HTML.
 */
function findHtmlElement(
    html: string,
    openRegex: RegExp,
    closeRegex: RegExp
): { start: number; end: number; content: string } | null {
    openRegex.lastIndex = 0;
    const open = openRegex.exec(html);
    if (!open) {
        return null;
    }
    const contentStart = findHtmlTagEnd(html, openRegex.lastIndex);
    if (contentStart < 0) {
        return null;
    }
    closeRegex.lastIndex = contentStart;
    const close = closeRegex.exec(html);
    if (!close) {
        return null;
    }
    return { start: open.index, end: closeRegex.lastIndex, content: html.slice(contentStart, close.index) };
}

/** `html` with every complete `<!-- … -->` comment removed; an unterminated comment is left in place. */
function removeHtmlComments(html: string): string {
    let result = '';
    let from = 0;
    for (let start = html.indexOf('<!--'); start >= 0; start = html.indexOf('<!--', from)) {
        const end = html.indexOf('-->', start + 4);
        if (end < 0) {
            break;
        }
        result += html.slice(from, start);
        from = end + 3;
    }
    return result + html.slice(from);
}

// An empty table cell may contain a paragraph with only a line break.
const HTML_EMPTY_PARAGRAPH_REGEX = /* #__PURE__ */ new RegExp(
    String.raw`^<p\b${HTML_TAG_ATTRIBUTES}>\s*<br\s*\/?>\s*<\/p\s*>$`,
    'i'
);

function isBlankLine(line: string[] | undefined): boolean {
    return line?.length === 1 && line[0] === '';
}

enum CellClearType {
    CellRange,
    SelectedRows,
    FocusedCell,
}

/** @knipIgnore Used in tests */
export function stringToArray(strData: string, delimiter = ','): string[][] {
    const data: string[][] = [];
    const isNewline = (char: string) => char === '\r' || char === '\n';

    let insideQuotedField = false;

    if (strData === '') {
        return [['']];
    }

    // iterate over each character, keep track of current row and column (of the returned array)
    for (let row = 0, column = 0, position = 0; position < strData.length; position++) {
        const previousChar = strData[position - 1];
        const currentChar = strData[position];
        const nextChar = strData[position + 1];
        const ensureDataExists = () => {
            if (!data[row]) {
                // create row if it doesn't exist
                data[row] = [];
            }

            if (!data[row][column]) {
                // create column if it doesn't exist
                data[row][column] = '';
            }
        };

        ensureDataExists();

        if (currentChar === '"') {
            if (insideQuotedField) {
                if (nextChar === '"') {
                    // unescape double quote
                    data[row][column] += '"';
                    position++;
                } else {
                    // exit quoted field
                    insideQuotedField = false;
                }

                // continue;
            } else if (previousChar === undefined || previousChar === delimiter || isNewline(previousChar)) {
                // enter quoted field
                insideQuotedField = true;
                // continue;
            }
        }

        if (!insideQuotedField && currentChar !== '"') {
            if (currentChar === delimiter) {
                // move to next column
                column++;
                ensureDataExists();

                continue;
            } else if (isNewline(currentChar)) {
                // move to next row
                column = 0;
                row++;
                ensureDataExists();

                if (currentChar === '\r' && nextChar === '\n') {
                    // skip over second newline character if it exists
                    position++;
                }

                continue;
            }
        }

        // add current character to current column
        data[row][column] += currentChar;
    }

    return data;
}

export class ClipboardService extends BeanStub implements NamedBean, IClipboardService {
    beanName = 'clipboardSvc' as const;

    private clientSideRowModel: IClientSideRowModel | null = null;
    private gridCtrl: GridCtrl | null = null;
    private lastPasteOperationTime: number = 0;

    private navigatorApiFailed = false;

    public postConstruct(): void {
        const { gos, rowModel, ctrlsSvc } = this.beans;
        if (_isClientSideRowModel(gos, rowModel)) {
            this.clientSideRowModel = rowModel;
        }

        ctrlsSvc.whenReady(this, (p) => {
            this.gridCtrl = p.gridCtrl;
        });
    }

    public override destroy(): void {
        super.destroy();

        this.clientSideRowModel = null;
        this.gridCtrl = null;
    }

    public pasteFromClipboard(): void {
        // Method 1 - native clipboard API, available in modern chrome browsers
        const allowNavigator = !this.gos.get('suppressClipboardApi');
        // Some browsers (Firefox) do not allow Web Applications to read from
        // the clipboard so verify if not only the ClipboardAPI is available,
        // but also if the `readText` method is public.
        if (allowNavigator && !this.navigatorApiFailed && typeof navigator.clipboard?.readText === 'function') {
            void this.pasteFromClipboardApi(navigator.clipboard);
        } else {
            this.pasteFromClipboardLegacy();
        }
    }

    private async pasteFromClipboardApi(clipboard: Clipboard): Promise<void> {
        let result: ClipboardReadResult | null = null;
        if (this.isHtmlReconciliationEnabled() && typeof clipboard.read === 'function') {
            // The HTML table shape can distinguish selected blank cells from an extra plain-text line.
            result = await this.tryReadItems(clipboard, true);
            if (!this.isAlive()) {
                return;
            }
            if (!result || result.htmlReadFailed) {
                // A sanitised read may still retain the table when unsanitised HTML is unavailable.
                const sanitisedResult = await this.tryReadItems(clipboard, false);
                if (!this.isAlive()) {
                    return;
                }
                if (!result || sanitisedResult?.html) {
                    result = sanitisedResult;
                }
            }
        }

        let data = result?.data;
        if (data == null) {
            try {
                data = await clipboard.readText();
            } catch (error) {
                if (this.isAlive()) {
                    this.warn(40, { error, method: 'readText' });
                    this.navigatorApiFailed = true;
                    this.pasteFromClipboardLegacy();
                }
                return;
            }
        }

        if (this.isAlive()) {
            this.processClipboardData(data, result?.html);
        }
    }

    private async tryReadItems(clipboard: Clipboard, unsanitised: boolean): Promise<ClipboardReadResult | null> {
        try {
            const items = await (unsanitised
                ? (clipboard as ClipboardWithUnsanitizedRead).read({ unsanitized: ['text/html'] })
                : clipboard.read());
            return await this.readClipboardItems(items);
        } catch {
            return null;
        }
    }

    private async readClipboardItems(items: ClipboardItems): Promise<ClipboardReadResult> {
        const item = items.find((item) => item.types.includes('text/plain'));
        if (!item) {
            // readText is the preferred source when the items carry no plain text.
            return {};
        }

        const data = await (await item.getType('text/plain')).text();
        if (!item.types.includes('text/html')) {
            return { data };
        }

        try {
            return { data, html: await (await item.getType('text/html')).text() };
        } catch {
            return { data, htmlReadFailed: true };
        }
    }

    private pasteFromClipboardLegacy(): void {
        // Method 2 - if modern API fails, the old school hack
        let defaultPrevented = false;
        let html: string | undefined;
        const handlePasteEvent = (e: ClipboardEvent) => {
            const currentPastOperationTime = Date.now();
            if (currentPastOperationTime - this.lastPasteOperationTime < 50) {
                defaultPrevented = true;
                e.preventDefault();
            }
            this.lastPasteOperationTime = currentPastOperationTime;
            const clipboardData = e.clipboardData;
            if (!defaultPrevented && clipboardData && this.isHtmlReconciliationEnabled()) {
                html = clipboardData.getData('text/html');
            }
        };

        this.executeOnTempElement(
            (textArea) => {
                textArea.addEventListener('paste', handlePasteEvent);
                textArea.focus({ preventScroll: true });
            },
            (element) => {
                if (!defaultPrevented) {
                    this.processClipboardData(element.value, html);
                }
            }
        );
    }

    private refocusLastFocusedCell(): void {
        const { focusSvc } = this.beans;
        const focusedCell = focusSvc.getFocusedCell();

        if (focusedCell) {
            focusSvc.setFocusedCell({
                rowIndex: focusedCell.rowIndex,
                column: focusedCell.column,
                rowPinned: focusedCell.rowPinned,
                forceBrowserFocus: true,
            });
        }
    }

    private getClipboardDelimiter() {
        const delimiter = this.gos.get('clipboardDelimiter');
        return _exists(delimiter) ? delimiter : '\t';
    }

    private isHtmlReconciliationEnabled(): boolean {
        return !this.gos.get('suppressLastEmptyLineOnPaste');
    }

    private processClipboardData(data: string, html?: string): void {
        if (data == null) {
            return;
        }

        const delimiter = this.getClipboardDelimiter();
        const htmlToReconcile = this.isHtmlReconciliationEnabled() ? html : undefined;
        let parsedData: string[][] | null = stringToArray(data, delimiter);

        if (htmlToReconcile && delimiter !== '\t' && /[\r\n]$/.test(data)) {
            // Excel's plain text uses tabs even when the grid is configured with another delimiter.
            // Use its table shape only to identify a synthetic final row, not to add HTML columns.
            if (isBlankLine(_last(parsedData))) {
                const tabularData = stringToArray(data, '\t');
                if (this.reconcileClipboardDataWithHtml(tabularData, htmlToReconcile)) {
                    parsedData.pop();
                }
            }
        }

        if (htmlToReconcile && delimiter === '\t') {
            this.reconcileClipboardDataWithHtml(parsedData, htmlToReconcile);
        }

        const userFunc = this.gos.getCallback('processDataFromClipboard');

        if (userFunc) {
            parsedData = userFunc({ data: parsedData });
        }

        if (parsedData == null) {
            return;
        }

        if (this.gos.get('suppressLastEmptyLineOnPaste')) {
            this.removeLastLineIfBlank(parsedData);
        }

        const { rangeSvc, editSvc } = this.beans;

        const pasteOperation = (
            cellsToFlash: Record<string, boolean>,
            updatedRowNodes: RowNode[],
            focusedCell: CellPosition,
            changedPath: ChangedPath | undefined
        ) => {
            const rangeActive = rangeSvc?.isMoreThanOneCell();
            const pasteIntoRange = rangeActive && !this.hasOnlyOneValueToPaste(parsedData!);

            if (pasteIntoRange) {
                this.pasteIntoActiveRange(parsedData!, cellsToFlash, updatedRowNodes, changedPath);
            } else {
                this.pasteStartingFromFocusedCell(parsedData!, cellsToFlash, updatedRowNodes, focusedCell, changedPath);
            }

            editSvc?.stopEditing(undefined, { source: SOURCE_PASTE });
        };

        this.doPasteOperation(pasteOperation);
    }

    private reconcileClipboardDataWithHtml(parsedData: string[][], html: string): boolean {
        const table = this.getHtmlTableShape(html, parsedData);
        if (!table) {
            return false;
        }

        const removeLastLine = parsedData.length === table.rowCount + 1 && isBlankLine(_last(parsedData));
        if (parsedData.length > table.rowCount && !removeLastLine) {
            return false;
        }

        const finalPlainRow = parsedData.length - (removeLastLine ? 2 : 1);
        const boundaryRows = table.boundaryRows;
        for (let i = 0, len = boundaryRows.length; i < len; ++i) {
            const { row, cellCount, hasNonEmptyMissingCell } = boundaryRows[i];
            if (row < finalPlainRow) {
                continue;
            }
            if (cellCount < (parsedData[row]?.length ?? 0) || hasNonEmptyMissingCell) {
                return false;
            }
        }

        if (removeLastLine) {
            parsedData.pop();
        }
        for (let i = 0, len = boundaryRows.length; i < len; ++i) {
            const { row, cellCount } = boundaryRows[i];
            if (row < finalPlainRow) {
                continue;
            }
            const plainRow = parsedData[row];
            const count = cellCount - (plainRow?.length ?? 0);
            if (plainRow) {
                for (let cell = 0; cell < count; ++cell) {
                    plainRow.push('');
                }
            } else {
                parsedData.push(Array(count).fill(''));
            }
        }
        return removeLastLine;
    }

    private getHtmlTableShape(
        html: string,
        parsedData: string[][]
    ): {
        rowCount: number;
        boundaryRows: { row: number; cellCount: number; hasNonEmptyMissingCell: boolean }[];
    } | null {
        const body = findHtmlElement(html, HTML_BODY_OPEN_REGEX, HTML_BODY_CLOSE_REGEX)?.content ?? html;
        const uncommentedBody = removeHtmlComments(body);
        if (uncommentedBody.includes('<!--')) {
            return null;
        }
        const table = findHtmlElement(uncommentedBody, HTML_TABLE_OPEN_REGEX, HTML_TABLE_CLOSE_REGEX);
        if (!table) {
            return null;
        }

        // Surrounding content may be an intended line rather than part of the table.
        const outsideTable = uncommentedBody.slice(0, table.start) + uncommentedBody.slice(table.end);
        if (outsideTable.trim()) {
            return null;
        }

        const tableContent = table.content;
        const boundaryRows: { row: number; cellCount: number; hasNonEmptyMissingCell: boolean }[] = [];
        const firstBoundaryRow = parsedData.length - 2;
        let rowCount = 0;
        let inRow = false;
        let cellName: string | undefined;
        let cellContentStart = 0;
        let cellCount = 0;
        let plainCellCount = 0;
        let hasNonEmptyMissingCell = false;
        let endOfPreviousTag = 0;
        for (
            let tagStart = tableContent.indexOf('<');
            tagStart >= 0;
            tagStart = tableContent.indexOf('<', endOfPreviousTag)
        ) {
            // every `<` must open a well-formed tag; a stray one means the HTML isn't a plain table
            HTML_TAG_NAME_REGEX.lastIndex = tagStart;
            const nameMatch = HTML_TAG_NAME_REGEX.exec(tableContent);
            if (!nameMatch) {
                return null;
            }
            const tagEnd = findHtmlTagEnd(tableContent, HTML_TAG_NAME_REGEX.lastIndex);
            if (tagEnd < 0) {
                return null;
            }
            if (!cellName && tableContent.slice(endOfPreviousTag, tagStart).trim()) {
                return null;
            }
            endOfPreviousTag = tagEnd;

            const tag = tableContent.slice(tagStart, tagEnd);
            const [, closingSlash, tagName] = nameMatch;
            const isClosingTag = closingSlash === '/';
            const name = tagName.toLowerCase();
            if (
                name === 'table' ||
                name === 'script' ||
                name === 'style' ||
                name === 'textarea' ||
                name === 'template'
            ) {
                return null;
            }
            if (name === 'td' || name === 'th') {
                if (isClosingTag) {
                    if (cellName !== name) {
                        return null;
                    }
                    if (
                        rowCount >= firstBoundaryRow &&
                        cellCount >= plainCellCount &&
                        !this.isEmptyHtmlCell(tableContent.slice(cellContentStart, tagStart))
                    ) {
                        hasNonEmptyMissingCell = true;
                    }
                    cellCount++;
                    cellName = undefined;
                } else {
                    if (!inRow || cellName || /\b(?:rowspan|colspan)\s*=/i.test(tag) || /\/\s*>$/.test(tag)) {
                        return null;
                    }
                    cellName = name;
                    cellContentStart = tagEnd;
                }
                continue;
            }
            if (name !== 'tr') {
                continue;
            }
            if (isClosingTag) {
                if (!inRow || cellName || !cellCount) {
                    return null;
                }
                if (rowCount >= firstBoundaryRow) {
                    boundaryRows.push({ row: rowCount, cellCount, hasNonEmptyMissingCell });
                }
                rowCount++;
                inRow = false;
            } else {
                if (inRow || cellName) {
                    return null;
                }
                inRow = true;
                cellCount = 0;
                plainCellCount = parsedData[rowCount]?.length ?? 0;
                hasNonEmptyMissingCell = false;
            }
        }

        return !inRow && !cellName && rowCount && !tableContent.slice(endOfPreviousTag).trim()
            ? { rowCount, boundaryRows }
            : null;
    }

    private isEmptyHtmlCell(content: string): boolean {
        const trimmed = content.trim();
        return !trimmed || HTML_EMPTY_PARAGRAPH_REGEX.test(trimmed);
    }

    // common code to paste operations, e.g. paste to cell, paste to range, and copy range down
    private doPasteOperation(
        pasteOperationFunc: (
            cellsToFlash: Record<string, boolean>,
            updatedRowNodes: RowNode[],
            focusedCell: CellPosition | null,
            changedPath: ChangedPath | null | undefined
        ) => void
    ): void {
        const source = 'clipboard';

        const { eventSvc, focusSvc, rowRenderer, gos, editSvc, selectionSvc } = this.beans;

        eventSvc.dispatchEvent({
            type: 'pasteStart',
            source,
        });

        const { clientSideRowModel } = this;
        const rootNode = clientSideRowModel?.rootNode;
        const changedPath = rootNode && this.beans.changedPathFactory?.newPath(gos.get('aggregateOnlyChangedColumns'));

        const cellsToFlash: Record<string, boolean> = {};
        const updatedRowNodes: RowNode[] = [];
        const focusedCell = focusSvc.getFocusedCell();

        selectionSvc?.beginSelectionBatch(); // the pasted rows are asked once they are aggregated
        try {
            editSvc?.beginBulkWrite();
            try {
                pasteOperationFunc(cellsToFlash, updatedRowNodes, focusedCell, changedPath);
            } finally {
                editSvc?.endBulkWrite();
            }
            if (changedPath) {
                clientSideRowModel.doAggregate(changedPath);
            }
        } finally {
            selectionSvc?.endSelectionBatch();
        }

        const nodesToRefresh: RowNode[] = updatedRowNodes.slice();
        if (changedPath) {
            // add all nodes impacted by aggregation, as they need refreshed also.
            _forEachChangedGroupDepthFirst(rootNode, clientSideRowModel.hierarchical, changedPath, (rowNode) => {
                nodesToRefresh.push(rowNode);
            });
        }

        // clipboardSvc has to do changeDetection itself, to prevent repeat logic in favour of batching.
        // changeDetectionSvc is disabled for this action.
        rowRenderer.refreshCells({ rowNodes: nodesToRefresh });

        this.dispatchFlashCells(cellsToFlash);
        this.fireRowChanged(updatedRowNodes);

        // refocuses the cell unless focus has left the grid
        const focused = _getActiveDomElement(this.beans);
        if (_isNothingFocused(this.beans, focused) || this.beans.eRootDiv.contains(focused)) {
            this.refocusLastFocusedCell();
        }
        eventSvc.dispatchEvent({
            type: 'pasteEnd',
            source,
        });
    }

    private getPreProcessRangeCallback(clipboardData: string[][]): RangeCallback {
        return (cellRange: CellRange) => {
            const { rangeSvc } = this.beans;

            if (!rangeSvc) {
                return;
            }

            const { rowDiff, colDiff } = this.getAdjustedRangeDimensionForPaste(cellRange, clipboardData);

            if (rowDiff !== 0) {
                rangeSvc.extendRangeRowCountBy(cellRange, rowDiff);
            }

            if (colDiff !== 0) {
                rangeSvc.extendRangeColumnCountBy(cellRange, colDiff);
            }
        };
    }

    private getAdjustedRangeDimensionForPaste(
        cellRange: CellRange,
        clipboardData: string[][]
    ): { colDiff: number; rowDiff: number } {
        const rangeSvc = this.beans.rangeSvc!;

        const clipboardRowCount = clipboardData.length;
        const rangeRowCount = rangeSvc.getRangeRowCount(cellRange);
        const isRowMultiple = rangeRowCount >= clipboardRowCount && rangeRowCount % clipboardRowCount === 0;

        const clipboardColCount = clipboardData[0].length;
        const rangeColCount = cellRange.columns.length;
        const isColMultiple = rangeColCount >= clipboardColCount && rangeColCount % clipboardColCount === 0;

        return {
            rowDiff: isRowMultiple ? 0 : clipboardRowCount - rangeRowCount,
            colDiff: isColMultiple ? 0 : clipboardColCount - rangeColCount,
        };
    }

    private pasteIntoActiveRange(
        clipboardData: string[][],
        cellsToFlash: Record<string, boolean>,
        updatedRowNodes: RowNode[],
        changedPath: ChangedPath | undefined
    ) {
        let indexOffset = 0;
        let dataRowIndex = 0;

        const rowCallback: RowCallback = (
            currentRow: RowPosition,
            rowNode: RowNode,
            range: CellRange,
            rangeIndex: number
        ) => {
            const atEndOfClipboardData = rangeIndex - indexOffset >= clipboardData.length;

            if (atEndOfClipboardData) {
                if (rangeIndex % clipboardData.length !== 0) {
                    return;
                }

                // increment offset and reset data index to repeat paste of data
                indexOffset += dataRowIndex;
                dataRowIndex = 0;
            }

            const currentRowData = clipboardData[rangeIndex - indexOffset];

            // otherwise we are not the first row, so copy
            updatedRowNodes.push(rowNode);

            const processCellFromClipboardFunc = this.gos.getCallback('processCellFromClipboard');
            const columns = range.columns as AgColumn[];

            // remove the selection column (paste into selection is not supported)
            // this columns should be removed from the paste operation but not
            // from the range itself.
            const selectionColIdx = columns.findIndex((col) => isColumnSelectionCol(col));
            if (selectionColIdx !== -1) {
                columns.splice(selectionColIdx, 1);
            }

            for (let idx = 0; idx < columns.length; idx++) {
                const column = columns[idx];
                if (!column.isCellEditable(rowNode) || column.isSuppressPaste(rowNode)) {
                    continue;
                }

                // repeat data for columns we don't have data for - happens when to range is bigger than copied data range
                let calculatedIdx = idx;
                if (idx >= currentRowData.length) {
                    calculatedIdx = idx % currentRowData.length;
                }

                const newValue = this.processCell(
                    rowNode,
                    column,
                    currentRowData[calculatedIdx],
                    EXPORT_TYPE_DRAG_COPY,
                    processCellFromClipboardFunc,
                    true
                );

                rowNode.setDataValue(column, newValue, SOURCE_PASTE);
                changedPath?.addCell(rowNode.parent, column.getId());

                const { rowIndex, rowPinned } = currentRow;
                const cellId = _createCellId({ rowIndex, column, rowPinned });
                cellsToFlash[cellId] = true;
            }

            dataRowIndex++;
        };

        this.iterateActiveRanges(rowCallback, false, this.getPreProcessRangeCallback(clipboardData));
    }

    private getDisplayedColumnsStartingAt(column: AgColumn): AgColumn[] {
        let currentColumn: AgColumn | null = column;
        const columns: AgColumn[] = [];
        const { visibleCols } = this.beans;

        // first, skip row numbers column and selection column
        while (currentColumn && isSpecialCol(currentColumn)) {
            currentColumn = visibleCols.getColAfter(currentColumn);
        }

        while (currentColumn != null) {
            columns.push(currentColumn);
            currentColumn = visibleCols.getColAfter(currentColumn);
        }

        return columns;
    }

    private pasteStartingFromFocusedCell(
        parsedData: string[][],
        cellsToFlash: Record<string, boolean>,
        updatedRowNodes: RowNode[],
        focusedCell: CellPosition,
        changedPath: ChangedPath | undefined
    ) {
        if (!focusedCell) {
            return;
        }

        const currentRow: RowPosition = { rowIndex: focusedCell.rowIndex, rowPinned: focusedCell.rowPinned };
        const columnsToPasteInto = this.getDisplayedColumnsStartingAt(focusedCell.column as AgColumn);

        if (this.isPasteSingleValueIntoRange(parsedData)) {
            this.pasteSingleValueIntoRange(parsedData, updatedRowNodes, cellsToFlash, changedPath);
        } else {
            this.pasteMultipleValues(
                parsedData,
                currentRow,
                updatedRowNodes,
                columnsToPasteInto,
                cellsToFlash,
                EXPORT_TYPE_CLIPBOARD,
                changedPath
            );
        }
    }

    // if range is active, and only one cell, then we paste this cell into all cells in the active range.
    private isPasteSingleValueIntoRange(parsedData: string[][]): boolean {
        const rangeSvc = this.beans.rangeSvc;
        return this.hasOnlyOneValueToPaste(parsedData) && !!rangeSvc && !rangeSvc.isEmpty();
    }

    private pasteSingleValueIntoRange(
        parsedData: string[][],
        updatedRowNodes: RowNode[],
        cellsToFlash: Record<string, boolean>,
        changedPath: ChangedPath | undefined
    ) {
        const value = parsedData[0][0];

        const rowCallback: RowCallback = (currentRow: RowPosition, rowNode: RowNode, range: CellRange) => {
            updatedRowNodes.push(rowNode);
            range.columns.forEach((column: AgColumn) =>
                this.updateCellValue(rowNode, column, value, cellsToFlash, EXPORT_TYPE_CLIPBOARD, changedPath)
            );
        };

        this.iterateActiveRanges(rowCallback);
    }

    private hasOnlyOneValueToPaste(parsedData: string[][]) {
        return parsedData.length === 1 && parsedData[0].length === 1;
    }

    public copyRangeDown(): void {
        const { rangeSvc, gos, formula, valueSvc } = this.beans;
        if (!rangeSvc || rangeSvc.isEmpty()) {
            return;
        }

        const firstRowValues: any[] = [];

        const pasteOperation = (
            cellsToFlash: Record<string, boolean>,
            updatedRowNodes: RowNode[],
            focusedCell: CellPosition,
            changedPath: ChangedPath | undefined
        ) => {
            const processCellForClipboardFunc = gos.getCallback('processCellForClipboard');
            const processCellFromClipboardFunc = gos.getCallback('processCellFromClipboard');

            const rowCallback: RowCallback = (currentRow: RowPosition, rowNode: RowNode, range: CellRange) => {
                const { columns } = range;
                // take reference of first row, this is the one we will be using to copy from
                if (!firstRowValues.length) {
                    // two reasons for looping through columns
                    columns.forEach((column: AgColumn) => {
                        // get the initial values to copy down
                        const value = this.processCell(
                            rowNode,
                            column,
                            valueSvc.getValue(column, rowNode, 'batch'),
                            EXPORT_TYPE_DRAG_COPY,
                            processCellForClipboardFunc,
                            false,
                            true
                        );

                        firstRowValues.push(value);
                    });
                } else {
                    // otherwise we are not the first row, so copy
                    updatedRowNodes.push(rowNode);
                    columns.forEach((column: AgColumn, index) => {
                        if (!column.isCellEditable(rowNode) || column.isSuppressPaste(rowNode)) {
                            return;
                        }

                        const isFormula = column.allowFormula && formula?.isFormula(firstRowValues[index]);

                        if (isFormula) {
                            firstRowValues[index] = formula?.updateFormulaByOffset({
                                value: firstRowValues[index],
                                rowDelta: 1,
                            });
                        }

                        const firstRowValue = this.processCell(
                            rowNode,
                            column,
                            firstRowValues[index],
                            EXPORT_TYPE_DRAG_COPY,
                            processCellFromClipboardFunc,
                            true
                        );

                        rowNode.setDataValue(column, firstRowValue, SOURCE_PASTE);
                        changedPath?.addCell(rowNode.parent, column.getId());

                        const { rowIndex, rowPinned } = currentRow;
                        const cellId = _createCellId({ rowIndex, column, rowPinned });
                        cellsToFlash[cellId] = true;
                    });
                }
            };

            this.iterateActiveRanges(rowCallback, true);
        };

        this.doPasteOperation(pasteOperation);
    }

    private removeLastLineIfBlank(parsedData: string[][]): void {
        // remove last row if empty, excel puts empty last row in
        const lastLine = _last(parsedData);

        if (isBlankLine(lastLine)) {
            // do not remove the last empty line when that is the only line pasted
            if (parsedData.length === 1) {
                return;
            }
            _removeFromArray(parsedData, lastLine);
        }
    }

    private fireRowChanged(rowNodes: RowNode[]): void {
        if (this.gos.get('editType') !== 'fullRow') {
            return;
        }

        for (const rowNode of rowNodes) {
            this.eventSvc.dispatchEvent({
                type: 'rowValueChanged',
                node: rowNode,
                data: rowNode.data,
                rowIndex: rowNode.rowIndex!,
                rowPinned: rowNode.rowPinned,
            });
        }
    }

    /** Returns true when a row should be skipped during paste. */
    private shouldSkipPasteRow(row: RowNode, columns: AgColumn[], skipGroupRows: boolean): boolean {
        if (row.detail || row.footer) {
            return true;
        }
        if (skipGroupRows && row.group) {
            // Allow the group row through if any paste column is editable for it
            for (const col of columns) {
                if (col.isCellEditable(row)) {
                    return false;
                }
            }
            return true;
        }
        return false;
    }

    private pasteMultipleValues(
        clipboardGridData: string[][],
        currentRow: RowPosition | null,
        updatedRowNodes: RowNode[],
        columnsToPasteInto: AgColumn[],
        cellsToFlash: Record<string, boolean>,
        type: string,
        changedPath: ChangedPath | undefined
    ): void {
        let rowPointer = currentRow;

        const beans = this.beans;
        const { gos } = beans;

        // If doing CSRM and NOT tree data, group rows are aggregates and read-only by default.
        const skipGroupRows = this.clientSideRowModel != null && !gos.get('enableGroupEdit') && !gos.get('treeData');

        const getNextGoodRowNode = () => {
            while (rowPointer) {
                const res = _getRowNode(beans, rowPointer);
                rowPointer = _getRowBelow(beans, {
                    rowPinned: rowPointer.rowPinned,
                    rowIndex: rowPointer.rowIndex,
                });
                if (res != null && !this.shouldSkipPasteRow(res, columnsToPasteInto, skipGroupRows)) {
                    return res;
                }
            }
            return null;
        };

        for (const clipboardRowData of clipboardGridData) {
            const rowNode = getNextGoodRowNode();

            // if we have come to end of rows in grid, then skip
            if (!rowNode) {
                continue;
            }

            clipboardRowData.forEach((value, index) =>
                this.updateCellValue(rowNode, columnsToPasteInto[index], value, cellsToFlash, type, changedPath)
            );

            updatedRowNodes.push(rowNode);
        }
    }

    private updateCellValue(
        rowNode: RowNode | null,
        column: AgColumn | null,
        value: string,
        cellsToFlash: Record<string, boolean>,
        type: string,
        changedPath: ChangedPath | undefined
    ) {
        if (!rowNode || !column?.isCellEditable(rowNode) || column?.isSuppressPaste(rowNode)) {
            return;
        }

        const processedValue = this.processCell(
            rowNode,
            column,
            value,
            type,
            this.gos.getCallback('processCellFromClipboard'),
            true
        );

        rowNode.setDataValue(column, processedValue, SOURCE_PASTE);

        const { rowIndex, rowPinned } = rowNode;
        const cellId = _createCellId({ rowIndex: rowIndex!, column, rowPinned });
        cellsToFlash[cellId] = true;
        changedPath?.addCell(rowNode.parent, column.getId());
    }

    public copyToClipboard(params: IClipboardCopyParams = {}): void {
        this.copyOrCutToClipboard(params);
    }

    public cutToClipboard(params: IClipboardCopyParams = {}, source: 'api' | 'ui' | 'contextMenu' = 'api'): void {
        if (this.gos.get('suppressCutToClipboard')) {
            return;
        }

        this.eventSvc.dispatchEvent({
            type: 'cutStart',
            source,
        });

        this.copyOrCutToClipboard(params, true);

        this.eventSvc.dispatchEvent({
            type: 'cutEnd',
            source,
        });
    }

    private copyOrCutToClipboard(params: IClipboardCopyParams, cut?: boolean): void {
        let { includeHeaders, includeGroupHeaders } = params;
        const { gos, focusSvc } = this.beans;

        // don't override 'includeHeaders' if it has been explicitly set to 'false'
        includeHeaders ??= gos.get('copyHeadersToClipboard');

        includeGroupHeaders ??= gos.get('copyGroupHeadersToClipboard');

        const copyParams = { includeHeaders, includeGroupHeaders };
        const rowSelection = gos.get('rowSelection');
        const cellSelection = gos.get('cellSelection');

        let cellClearType: CellClearType | null = null;
        // Copy priority is Range > Row > Focus
        if (this.shouldCopyCells(cellSelection, rowSelection)) {
            this.copySelectedRangeToClipboard(copyParams);
            cellClearType = CellClearType.CellRange;
        } else if (this.shouldCopyRows(rowSelection)) {
            this.copySelectedRowsToClipboard(copyParams);
            cellClearType = CellClearType.SelectedRows;
        } else if (focusSvc.isAnyCellFocused()) {
            this.copyFocusedCellToClipboard(copyParams);
            cellClearType = CellClearType.FocusedCell;
        }

        if (cut && cellClearType !== null) {
            this.clearCellsAfterCopy(cellClearType);
        }
    }

    private shouldCopyCells(cellSelection?: GridOptions['cellSelection'], rowSelection?: GridOptions['rowSelection']) {
        const { rangeSvc, selectionSvc, gos } = this.beans;
        if (!rangeSvc || rangeSvc.isEmpty()) {
            return false;
        }

        if (cellSelection) {
            // If `cellSelection` is defined, user is using the new cell selection API, so we only copy
            // cells by default.
            const shouldCopyRowsInstead =
                typeof rowSelection === 'object' && rowSelection.copySelectedRows && !selectionSvc?.isEmpty();
            return !shouldCopyRowsInstead;
        } else {
            // If user is using the deprecated API, we preserve the previous behaviour
            const suppressCopySingleCellRanges = gos.get('suppressCopySingleCellRanges');
            const shouldSkip = !rangeSvc.isMoreThanOneCell() && suppressCopySingleCellRanges;
            return !shouldSkip;
        }
    }

    private shouldCopyRows(rowSelection?: GridOptions['rowSelection']) {
        const { selectionSvc, gos } = this.beans;
        if (selectionSvc?.isEmpty() ?? true) {
            return false;
        }

        if (rowSelection && typeof rowSelection !== 'string') {
            // If `rowSelection` is defined as an object, user is using the new selection API, so we determine
            // behaviour based on `copySelectedRows`
            return rowSelection.copySelectedRows ?? false;
        } else {
            // If user is using the deprecated API, we preserve the previous behaviour
            return !gos.get('suppressCopyRowsToClipboard');
        }
    }

    public copiesRangeOrSelectedRows(): boolean {
        const gos = this.gos;
        const rowSelection = gos.get('rowSelection');
        // mirrors the Range > Row > Focus priority of `copyOrCutToClipboard`, minus the focused-cell fallback
        return this.shouldCopyCells(gos.get('cellSelection'), rowSelection) || this.shouldCopyRows(rowSelection);
    }

    private clearCellsAfterCopy(type: CellClearType) {
        const beans = this.beans;
        const { rangeSvc, focusSvc, eventSvc } = beans;
        eventSvc.dispatchEvent({ type: 'keyShortcutChangedCellStart' });
        if (type === CellClearType.CellRange) {
            rangeSvc!.clearCellRangeCellValues({ cellEventSource: 'clipboardSvc' });
        } else if (type === CellClearType.SelectedRows) {
            this.clearSelectedRows();
        } else {
            const focusedCell = focusSvc.getFocusedCell();
            if (focusedCell == null) {
                return;
            }

            const rowNode = _getRowNode(beans, focusedCell);
            if (rowNode) {
                this.clearCellValue(rowNode, focusedCell.column as AgColumn);
            }
        }
        eventSvc.dispatchEvent({ type: 'keyShortcutChangedCellEnd' });
    }

    private clearSelectedRows(): void {
        const { selectionSvc, visibleCols } = this.beans;
        const selected = selectionSvc?.getSelectedNodes() ?? [];
        const columns = visibleCols.allCols;

        for (const row of selected) {
            for (const col of columns) {
                this.clearCellValue(row, col);
            }
        }
    }

    private clearCellValue(rowNode: RowNode, column: AgColumn): void {
        if (!column.isCellEditable(rowNode)) {
            return;
        }
        const deleteValue = this.beans.valueSvc.getDeleteValue(column, rowNode);
        rowNode.setDataValue(column, deleteValue, 'clipboardSvc');
    }

    private iterateActiveRanges(rowCallback: RowCallback, onlyFirst?: boolean, preProcessRange?: RangeCallback): void {
        const rangeSvc = this.beans.rangeSvc;
        if (!rangeSvc || rangeSvc.isEmpty()) {
            return;
        }

        const currentCellRanges = rangeSvc.getCellRanges();
        const cellRanges = onlyFirst ? [currentCellRanges[0]] : currentCellRanges;

        for (const cellRange of cellRanges) {
            this.iterateActiveRange({ cellRange, rowCallback, preProcessRange });
        }
    }

    private iterateActiveRange(params: {
        cellRange: CellRange;
        rowCallback: RowCallback;
        preProcessRange?: RangeCallback;
    }): void {
        const { cellRange, preProcessRange, rowCallback } = params;
        const { beans } = this;
        const { rangeSvc } = beans;

        if (!rangeSvc) {
            return;
        }

        if (preProcessRange) {
            preProcessRange(cellRange);
        }

        let currentRow: RowPosition | null = rangeSvc.getRangeStartRow(cellRange);
        const lastRow = rangeSvc.getRangeEndRow(cellRange);

        let rangeIndex = 0;
        let isLastRow = false;

        // the currentRow could be missing if the user sets the active range manually, and sets a range
        // that is outside of the grid (eg. sets range rows 0 to 100, but grid has only 20 rows).
        while (!isLastRow && currentRow != null) {
            const rowNode = _getRowNode(beans, currentRow)!;
            isLastRow = _isSameRow(currentRow, lastRow);

            rowCallback(currentRow, rowNode, cellRange, rangeIndex++);

            currentRow = _getRowBelow(beans, currentRow);
        }
    }

    public copySelectedRangeToClipboard(params: IClipboardCopyParams = {}): void {
        const rangeSvc = this.beans.rangeSvc;
        if (!rangeSvc || rangeSvc.isEmpty()) {
            return;
        }

        const allRangesMerge = rangeSvc.areAllRangesAbleToMerge();
        const { data, cellsToFlash } = allRangesMerge
            ? this.buildDataFromMergedRanges(rangeSvc, params)
            : this.buildDataFromRanges(rangeSvc, params);

        this.copyDataToClipboard(data);
        this.dispatchFlashCells(cellsToFlash);
    }

    private buildDataFromMergedRanges(rangeSvc: IRangeService, params: IClipboardCopyParams): DataForCellRangesType {
        const columnsSet: Set<AgColumn> = new Set();
        const ranges = rangeSvc.getCellRanges();
        const rowPositionsMap: Map<string, boolean> = new Map();
        const allRowPositions: RowPosition[] = [];
        const allCellsToFlash: CellsToFlashType = {};

        const isClientSideRowModel = _isClientSideRowModel(this.gos, this.beans.rowModel);
        const flatCache = new Set();
        if (!isClientSideRowModel) {
            this.beans.rowModel.forEachNode((node) => {
                flatCache.add(node.rowIndex);
            });
        }

        for (const range of ranges) {
            range.columns.forEach((col: AgColumn) => columnsSet.add(col));
            const { rowPositions, cellsToFlash } = this.getRangeRowPositionsAndCellsToFlash(rangeSvc, range);
            for (const rowPosition of rowPositions) {
                const isInCache = flatCache.has(rowPosition.rowIndex);
                if (!isClientSideRowModel && !isInCache) {
                    continue; // skip rows that are not in the flat cache
                }
                const rowPositionAsString = `${rowPosition.rowIndex}-${rowPosition.rowPinned || 'null'}`;
                if (!rowPositionsMap.get(rowPositionAsString)) {
                    rowPositionsMap.set(rowPositionAsString, true);
                    allRowPositions.push(rowPosition);
                }
            }
            Object.assign(allCellsToFlash, cellsToFlash);
        }

        const exportedColumns = Array.from(columnsSet);

        exportedColumns.sort((a, b) => a.allColsIndex - b.allColsIndex);

        const data = this.buildExportParams({
            columns: exportedColumns,
            rowPositions: allRowPositions,
            includeHeaders: params.includeHeaders,
            includeGroupHeaders: params.includeGroupHeaders,
        });

        return { data, cellsToFlash: allCellsToFlash };
    }

    private buildDataFromRanges(rangeSvc: IRangeService, params: IClipboardCopyParams): DataForCellRangesType {
        const ranges = rangeSvc.getCellRanges();
        const data: string[] = [];
        const allCellsToFlash: CellsToFlashType = {};

        for (const range of ranges) {
            const { rowPositions, cellsToFlash } = this.getRangeRowPositionsAndCellsToFlash(rangeSvc, range);
            Object.assign(allCellsToFlash, cellsToFlash);
            data.push(
                this.buildExportParams({
                    columns: range.columns as AgColumn[],
                    rowPositions: rowPositions,
                    includeHeaders: params.includeHeaders,
                    includeGroupHeaders: params.includeGroupHeaders,
                })
            );
        }

        return { data: data.join('\n'), cellsToFlash: allCellsToFlash };
    }

    private getRangeRowPositionsAndCellsToFlash(
        rangeSvc: IRangeService,
        range: CellRange
    ): { rowPositions: RowPosition[]; cellsToFlash: CellsToFlashType } {
        const rowPositions: RowPosition[] = [];
        const cellsToFlash: CellsToFlashType = {};
        const startRow = rangeSvc.getRangeStartRow(range);
        const lastRow = rangeSvc.getRangeEndRow(range);
        let node: RowPosition | null = startRow;

        while (node) {
            rowPositions.push(node);
            for (const column of range.columns) {
                const { rowIndex, rowPinned } = node;
                const cellId = _createCellId({ rowIndex, column, rowPinned });
                cellsToFlash[cellId] = true;
            }
            if (_isSameRow(node, lastRow)) {
                break;
            }
            node = _getRowBelow(this.beans, node);
        }

        return { rowPositions, cellsToFlash };
    }

    private getCellsToFlashFromRowNodes(rowNodes: RowNode[]): CellsToFlashType {
        const allDisplayedColumns = this.beans.visibleCols.allCols;
        const cellsToFlash: CellsToFlashType = {};
        for (let i = 0; i < rowNodes.length; i++) {
            const { level, rowIndex: index, rowPinned, sibling } = rowNodes[i];

            // Account for the grand total row (sibling of root node)
            const rowIndex = level === -1 ? sibling?.rowIndex : index;

            if (rowIndex == null) {
                continue;
            }
            for (let j = 0; j < allDisplayedColumns.length; j++) {
                const column = allDisplayedColumns[j];
                const cellId = _createCellId({ rowIndex, column, rowPinned });
                cellsToFlash[cellId] = true;
            }
        }

        return cellsToFlash;
    }

    private copyFocusedCellToClipboard(params: IClipboardCopyParams = {}): void {
        let focusedCell = this.beans.focusSvc.getFocusedCell();

        if (focusedCell == null) {
            return;
        }

        focusedCell = this.beans.rowSpanSvc?.getCellStart(focusedCell) ?? focusedCell;

        const cellId = _createCellId(focusedCell);
        const currentRow: RowPosition = { rowPinned: focusedCell.rowPinned, rowIndex: focusedCell.rowIndex };
        const column = focusedCell.column as AgColumn;

        const data = this.buildExportParams({
            columns: [column],
            rowPositions: [currentRow],
            includeHeaders: params.includeHeaders,
            includeGroupHeaders: params.includeGroupHeaders,
        });

        this.copyDataToClipboard(data);
        this.dispatchFlashCells({ [cellId]: true });
    }

    public copySelectedRowsToClipboard(params: IClipboardCopyRowsParams = {}): void {
        const { columnKeys, includeHeaders, includeGroupHeaders } = params;

        const data = this.buildExportParams({
            columns: columnKeys as (string | AgColumn)[] | undefined,
            includeHeaders,
            includeGroupHeaders,
        });

        this.copyDataToClipboard(data);
        const rowNodes = this.beans.selectionSvc?.getSelectedNodes() ?? [];
        this.dispatchFlashCells(this.getCellsToFlashFromRowNodes(rowNodes));
    }

    private buildExportParams(params: {
        columns?: (string | AgColumn)[];
        rowPositions?: RowPosition[];
        includeHeaders?: boolean;
        includeGroupHeaders?: boolean;
    }): string {
        const { columns, rowPositions, includeHeaders = false, includeGroupHeaders = false } = params;
        const { gos, csvCreator } = this.beans;

        const processRowGroupCallback = ({ node, column }: ProcessRowGroupForExportParams) => {
            const { value, valueFormatted } = this.beans.valueSvc.getValueForDisplay({
                column: column as AgColumn,
                node,
                includeValueFormatted: true,
                from: 'batch',
                transformValues: true,
            });

            const val = valueFormatted ?? value ?? '';
            const cb = gos.getCallback('processCellForClipboard');
            if (!cb) {
                return val;
            }
            return cb({
                column: column!,
                node,
                value: val,
                type: EXPORT_TYPE_CLIPBOARD,
                formatValue: (valueToFormat: any) =>
                    this.beans.valueSvc.formatValue(column as AgColumn, node, valueToFormat) ?? valueToFormat,
                parseValue: (valueToParse: any) =>
                    this.beans.valueSvc.parseValue(column as AgColumn, node, valueToParse, value) ?? valueToParse,
            });
        };
        const exportParams: InternalCsvExportParams = {
            columnKeys: columns,
            rowPositions,
            skipColumnHeaders: !includeHeaders,
            skipColumnGroupHeaders: !includeGroupHeaders,
            suppressQuotes: true,
            columnSeparator: this.getClipboardDelimiter(),
            onlySelected: !rowPositions,
            valueFrom: 'batch',
            transformValues: true,
            formatCellText: (column, value, text) => this.getCopyText(column, value, text),
            processCellCallback: gos.getCallback('processCellForClipboard'),
            processRowGroupCallback: processRowGroupCallback,
            processHeaderCallback: gos.getCallback('processHeaderForClipboard'),
            processGroupHeaderCallback: gos.getCallback('processGroupHeaderForClipboard'),
        };

        return csvCreator!.getDataAsCsv(exportParams, true);
    }

    private dispatchFlashCells(cellsToFlash: Record<string, boolean>): void {
        window.setTimeout(() => {
            this.eventSvc.dispatchEvent({
                type: 'flashCells',
                cells: cellsToFlash,
            });
        }, 0);
    }

    private processCell<T>(
        rowNode: RowNode | undefined,
        column: AgColumn,
        value: T,
        type: string,
        func?: (params: WithoutGridCommon<ProcessCellForExportParams>) => T,
        canParse?: boolean,
        canFormat?: boolean
    ): T {
        const { valueSvc, formula, dataTypeSvc, gos } = this.beans;
        if (func) {
            const params: WithoutGridCommon<ProcessCellForExportParams> = {
                column,
                node: rowNode,
                value,
                type,
                formatValue: (valueToFormat: any) =>
                    valueSvc.formatValue(column, rowNode ?? null, valueToFormat) ?? valueToFormat,
                parseValue: (valueToParse: string) =>
                    valueSvc.parseValue(
                        column,
                        rowNode ?? null,
                        valueToParse,
                        valueSvc.getValue(column, rowNode, 'edit')
                    ),
            };

            return func(params);
        }

        const useValueParser = column.colDef.useValueParserForImport !== false;
        const usesBaseDateParser = this.usesBaseDateParser(column);

        // Copy range down never leaves the grid, so a Date is copied as it is, unless the app reads the copied text
        if (
            value instanceof Date &&
            !Number.isNaN(value.getTime()) &&
            (usesBaseDateParser || (!useValueParser && dataTypeSvc?.isDateObjectColumn(column)))
        ) {
            if (canParse || (canFormat && !gos.exists('processCellFromClipboard'))) {
                return new Date(value) as T;
            }
        }

        if (canParse && useValueParser) {
            const date = usesBaseDateParser ? parseLosslessDateText(value) : null;
            if (date) {
                return date as T;
            }
            return valueSvc.parseValue(column, rowNode ?? null, value, valueSvc.getValue(column, rowNode, 'edit'));
        }

        if (canFormat && column.colDef.useValueFormatterForExport !== false) {
            if (formula?.isFormula(value)) {
                return value;
            }
            return valueSvc.formatValue(column, rowNode ?? null, value) ?? (value as any);
        }

        return value;
    }

    /** The text to copy for a cell. A Date whose `text` would not paste back to the same value gets its full date and time. */
    private getCopyText(column: AgColumn, value: unknown, text: string | null): string | null {
        if (!(value instanceof Date) || text == null || !this.usesBaseDateParser(column)) {
            return text;
        }
        const { gos, dataTypeSvc } = this.beans;
        const { useValueFormatterForExport, useValueParserForImport } = column.colDef;
        if (
            useValueFormatterForExport === false ||
            useValueParserForImport === false ||
            !dataTypeSvc!.usesBaseValueFormatter(column) ||
            gos.exists('processCellFromClipboard')
        ) {
            return text;
        }
        return getDateCopyText(value, text, dataTypeSvc!.getBaseDataType(column) === 'dateTime');
    }

    private usesBaseDateParser(column: AgColumn): boolean {
        const dataTypeSvc = this.beans.dataTypeSvc;
        return !!dataTypeSvc?.isDateObjectColumn(column) && dataTypeSvc.usesBaseValueParser(column);
    }

    private copyDataToClipboard(data: string): void {
        const userProvidedFunc = this.gos.getCallback('sendToClipboard');

        // method 1 - user provided func
        if (userProvidedFunc) {
            userProvidedFunc({ data });
            return;
        }

        // method 2 - native clipboard API, available in modern chrome browsers
        const allowNavigator = !this.gos.get('suppressClipboardApi');
        if (allowNavigator && navigator.clipboard) {
            navigator.clipboard.writeText(data).catch((e) => {
                this.warn(40, { error: e, method: 'writeText' });
                this.copyDataToClipboardLegacy(data);
            });
            return;
        }

        this.copyDataToClipboardLegacy(data);
    }

    private copyDataToClipboardLegacy(data: string): void {
        // method 3 - if all else fails, the old school hack
        this.executeOnTempElement((element) => {
            const eDocument = _getDocument(this.beans);

            element.value = data || ' '; // has to be non-empty value or execCommand will not do anything
            element.select();
            element.focus({ preventScroll: true });

            const result = eDocument.execCommand('copy');

            if (!result) {
                this.warn(41);
            }
        });
    }

    private executeOnTempElement(
        callbackNow: (element: HTMLTextAreaElement) => void,
        callbackAfter?: (element: HTMLTextAreaElement) => void
    ): void {
        if (!this.gridCtrl) {
            return;
        }

        const eDoc = _getDocument(this.beans);
        const eTempInput = eDoc.createElement('textarea');
        const style = eTempInput.style;
        style.width = '1px';
        style.height = '1px';

        // removing items from the DOM causes the document element to scroll to the
        // position where the element was positioned. Here we set scrollTop / scrollLeft
        // to prevent the document element from scrolling when we remove it from the DOM.
        const documentElement = eDoc.documentElement;
        style.top = documentElement.scrollTop + 'px';
        style.left = documentElement.scrollLeft + 'px';

        style.position = 'absolute';
        style.opacity = '0';

        const guiRoot = this.gridCtrl.getGui();
        const focusedBefore = _getDeepActiveElement(this.beans) as HTMLElement | null;
        const restoreFocus = () => {
            if (focusedBefore == null || _getActiveDomElement(this.beans) !== eTempInput) {
                return; // focus the user moved elsewhere meanwhile stays there
            }
            if (focusedBefore.isConnected) {
                focusedBefore.focus({ preventScroll: true });
            } else {
                // detached meanwhile: a re-rendered cell, or an earlier paste's textarea
                this.refocusLastFocusedCell();
            }
        };

        guiRoot.appendChild(eTempInput);

        try {
            callbackNow(eTempInput);
        } catch {
            this.warn(42);
        }

        //It needs 100 otherwise OS X seemed to not always be able to paste... Go figure...
        if (callbackAfter) {
            window.setTimeout(() => {
                try {
                    if (!this.isAlive()) {
                        return;
                    }
                    // before the callback, so one that throws still gives the focus back
                    restoreFocus();
                    callbackAfter(eTempInput);
                } finally {
                    eTempInput.remove();
                }
            }, 100);
        } else {
            restoreFocus();
            eTempInput.remove();
        }
    }
}
