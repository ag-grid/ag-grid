import { _escapeString } from 'ag-stack/core';

import type { XmlTreeElement } from '../../assets/xmlFactory';

const sheetFactory = {
    getTemplate(name: string, idx: number): XmlTreeElement {
        const sheetId = (idx + 1).toString();
        return {
            name: 'sheet',
            properties: {
                rawMap: {
                    name: _escapeString(name) ?? '',
                    sheetId: sheetId,
                    'r:id': `rId${sheetId}`,
                },
            },
        };
    },
};

export default sheetFactory;
