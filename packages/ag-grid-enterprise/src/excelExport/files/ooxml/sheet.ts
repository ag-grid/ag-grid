import type { XmlElement } from 'ag-grid-community';

const sheetFactory = {
    getTemplate(name: string, idx: number): XmlElement {
        const sheetId = (idx + 1).toString();
        return {
            name: 'sheet',
            properties: {
                rawMap: {
                    name: name,
                    sheetId: sheetId,
                    'r:id': `rId${sheetId}`,
                },
            },
        };
    },
};

export default sheetFactory;
