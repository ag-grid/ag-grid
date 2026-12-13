import { getExcelColumnWidth } from '../../assets/excelUtils';
import type { XmlTreeElement } from '../../assets/xmlFactory';
import type { WorksheetColumn } from '../../workbookTypes';

const colFactory = {
    getTemplate(config: WorksheetColumn, index: number): XmlTreeElement {
        const { outlineLevel, width } = config;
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
                    min: index + 1,
                    max: index + 1,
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
