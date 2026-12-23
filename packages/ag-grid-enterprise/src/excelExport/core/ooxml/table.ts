import { SPREADSHEET_NAMESPACE } from '../assets/excelConstants';
import { escapeExcelAttribute, getExcelColumnName } from '../assets/excelUtils';
import type { XmlTreeElement } from '../assets/xmlFactory';
import type { OoxmlTable } from '../workbookTypes';

const tableFactory = {
    getTemplate(dataTable: OoxmlTable, idx: number, displayNameToUse: string): XmlTreeElement {
        const {
            hideHeader,
            columns,
            rowRange,
            showRowStripes,
            showColumnStripes,
            showFilterButtons,
            highlightFirstColumn,
            highlightLastColumn,
        } = dataTable;

        const firstCell = `A${rowRange[0]}`;
        const lastCell = `${getExcelColumnName(columns.length)}${rowRange[1]}`;
        const ref = `${firstCell}:${lastCell}`;
        const id: string = `${idx + 1}`;

        const filters: XmlTreeElement[] = [];
        if (!hideHeader) {
            filters.push({
                name: 'autoFilter',
                properties: { rawMap: { ref } },
                children: showFilterButtons.map((visible, index) => ({
                    name: 'filterColumn',
                    properties: { rawMap: { colId: index, hiddenButton: visible ? 0 : 1 } },
                })),
            });
        }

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
                    headerRowCount: hideHeader ? 0 : undefined,
                    totalsRowShown: 0,
                    id,
                },
            },
            children: [
                ...filters,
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
                                name: escapeExcelAttribute(col),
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
