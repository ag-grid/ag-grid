import type { XmlElement } from 'ag-grid-community';

import type { OoxmlNamedStyle } from './styleTypes';

const borderFactory = {
    getTemplate(cellStyle: OoxmlNamedStyle): XmlElement {
        const { builtinId, name, xfId } = cellStyle;

        return {
            name: 'cellStyle',
            properties: {
                rawMap: {
                    builtinId,
                    name,
                    xfId,
                },
            },
        };
    },
};

export default borderFactory;
