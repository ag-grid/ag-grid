import type { ExcelColumn, XmlElement } from 'ag-grid-community';

import { getExcelColumnWidth } from '../../assets/excelUtils';

const colFactory = {
    getTemplate(config: ExcelColumn): XmlElement {
        const { min, max, outlineLevel, s, width, hidden, bestFit } = config;
        let excelWidth = 1;
        let customWidth = '0';

        if (width! > 1) {
            excelWidth = getExcelColumnWidth(width);
            customWidth = '1';
        }

        return {
            name: 'col',
            properties: {
                rawMap: {
                    min: min,
                    max: max,
                    outlineLevel: outlineLevel ?? undefined,
                    width: excelWidth,
                    style: s,
                    hidden: hidden ? '1' : '0',
                    bestFit: bestFit ? '1' : '0',
                    customWidth: customWidth,
                },
            },
        };
    },
};

export default colFactory;
