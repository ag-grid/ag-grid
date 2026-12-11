import type { XmlElement } from 'ag-grid-community';

const mergeCellFactory = {
    getTemplate(ref: string): XmlElement {
        return {
            name: 'mergeCell',
            properties: {
                rawMap: {
                    ref: ref,
                },
            },
        };
    },
};

export default mergeCellFactory;
