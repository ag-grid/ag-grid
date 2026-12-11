import type { XmlElement } from 'ag-grid-community';

import sheetFactory from './sheet';

const sheetsFactory = {
    getTemplate(names: string[]): XmlElement {
        return {
            name: 'sheets',
            children: names.map((sheet, idx) => sheetFactory.getTemplate(sheet, idx)),
        };
    },
};

export default sheetsFactory;
