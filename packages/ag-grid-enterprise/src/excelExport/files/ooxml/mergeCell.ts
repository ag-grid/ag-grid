import type { XmlTreeElement } from '../../assets/xmlFactory';

const mergeCellFactory = {
    getTemplate(ref: string): XmlTreeElement {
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
