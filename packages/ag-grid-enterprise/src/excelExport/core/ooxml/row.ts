import { getExcelColumnName } from '../assets/excelUtils';
import type { XmlTreeElement } from '../assets/xmlFactory';
import type { WorksheetCell, WorksheetRow } from '../workbookTypes';
import cellFactory from './cell';

const rowFactory = {
    getTemplate(config: WorksheetRow, idx: number, styleIds: ReadonlyMap<string, number>): XmlTreeElement {
        const { collapsed, hidden, height, outlineLevel, cells = [] } = config;
        addEmptyCells(cells, idx);
        const children = cells.filter(shouldDisplayCell).map((cell) => cellFactory.getTemplate(cell, styleIds));

        return {
            name: 'row',
            properties: {
                rawMap: {
                    r: idx + 1,
                    collapsed: collapsed ? '1' : '0',
                    hidden: hidden ? '1' : '0',
                    ht: height,
                    customHeight: height != null ? '1' : '0',
                    spans: '1:1',
                    outlineLevel: outlineLevel || undefined,
                },
            },
            children,
        };
    },
};

export default rowFactory;

const addEmptyCells = (cells: WorksheetCell[], rowIdx: number): void => {
    // insert from right to left so the original cell positions stay valid.
    for (let i = cells.length - 1; i >= 0; i--) {
        const cell = cells[i];
        if (!cell.mergeAcross) {
            continue;
        }
        const mergedCells: WorksheetCell[] = [];
        for (let j = 1; j <= cell.mergeAcross; j++) {
            mergedCells.push({
                ref: `${getExcelColumnName(cell.columnIndex! + 1 + j)}${rowIdx + 1}`,
                styleId: cell.styleId,
                data: { type: 'empty', value: null },
            });
        }
        cells.splice(i + 1, 0, ...mergedCells);
    }
};

const shouldDisplayCell = (cell: WorksheetCell) => {
    if (cell.mergeAcross != null || cell.styleId !== undefined || cell.note !== undefined) {
        return true;
    }

    return !!cell.data && cell.data.type !== 'empty' && cell.data.value !== '';
};
