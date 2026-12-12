import { getExcelColumnWidth } from '../../assets/excelUtils';
import type { XmlTreeElement } from '../../assets/xmlFactory';
import type { WorksheetColumn } from '../../workbookTypes';

const colFactory = {
    getTemplate(config: WorksheetColumn): XmlTreeElement {
        const { min, max, outlineLevel, width } = config;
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
                    min,
                    max,
                    outlineLevel,
                    width: excelWidth,
                    hidden: '0',
                    bestFit: '0',
                    customWidth,
                },
            },
        };
    },
};

export default colFactory;
