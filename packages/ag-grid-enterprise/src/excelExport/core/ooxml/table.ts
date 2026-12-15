import { _escapeString } from 'ag-stack/core';

import { SPREADSHEET_NAMESPACE } from '../assets/excelConstants';
import { getExcelColumnName, sanitizeTableName } from '../assets/excelUtils';
import type { XmlTreeElement } from '../assets/xmlFactory';
import type { OoxmlTable } from '../workbookTypes';

export function getTableDisplayName(displayName: string, index: number): string {
    return index ? `${displayName}_${index + 1}` : displayName;
}

const tableFactory = {
    getTemplate(dataTable: OoxmlTable, idx: number, displayNameToUse: string): XmlTreeElement {
        const {
            name,
            columns,
            rowRange,
            showRowStripes,
            showColumnStripes,
            showFilterButtons,
            highlightFirstColumn,
            highlightLastColumn,
        } = dataTable || {};

        const noRows = !rowRange || rowRange[0] - rowRange[1] === 0;
        if (!dataTable || !name || !Array.isArray(columns) || !columns.length || noRows) {
            return { name: 'table' };
        }

        const filterColumns = columns.map((col: string, idx: number) => ({
            name: 'filterColumn',
            properties: {
                rawMap: {
                    colId: idx.toString(), // for filters, this should start with 0
                    hiddenButton: showFilterButtons[idx] ? 0 : 1,
                },
            },
        }));

        const firstCell = `A${rowRange[0]}`;
        const lastCell = `${getExcelColumnName(columns.length)}${rowRange[1]}`;
        const ref = `${firstCell}:${lastCell}`;
        const id: string = `${idx + 1}`;

        return {
            name: 'table',
            properties: {
                rawMap: {
                    xmlns: SPREADSHEET_NAMESPACE,
                    'xmlns:mc': 'http://schemas.openxmlformats.org/markup-compatibility/2006',
                    'mc:Ignorable': 'xr xr3',
                    'xmlns:xr': 'http://schemas.microsoft.com/office/spreadsheetml/2014/revision',
                    'xmlns:xr3': 'http://schemas.microsoft.com/office/spreadsheetml/2016/revision3',
                    name: displayNameToUse,
                    displayName: displayNameToUse,
                    ref,
                    totalsRowShown: 0,
                    id,
                },
            },
            children: [
                {
                    name: 'autoFilter',
                    properties: {
                        rawMap: {
                            ref,
                        },
                    },
                    children: filterColumns,
                },
                {
                    name: 'tableColumns',
                    properties: {
                        rawMap: {
                            count: columns.length,
                        },
                    },
                    children: columns.map((col: string, idx: number) => ({
                        name: 'tableColumn',
                        children:
                            idx === dataTable.recordCountColumn
                                ? [{ name: 'calculatedColumnFormula', textNode: '1' }]
                                : undefined,
                        properties: {
                            rawMap: {
                                id: (idx + 1).toString(),
                                name: _escapeString(sanitizeTableName(col)),
                                dataCellStyle: 'Normal',
                            },
                        },
                    })),
                },
                {
                    name: 'tableStyleInfo',
                    properties: {
                        rawMap: {
                            name: 'TableStyleLight1',
                            showFirstColumn: highlightFirstColumn ? 1 : 0,
                            showLastColumn: highlightLastColumn ? 1 : 0,
                            showRowStripes: showRowStripes ? 1 : 0,
                            showColumnStripes: showColumnStripes ? 1 : 0,
                        },
                    },
                },
            ],
        };
    },
};

export default tableFactory;
