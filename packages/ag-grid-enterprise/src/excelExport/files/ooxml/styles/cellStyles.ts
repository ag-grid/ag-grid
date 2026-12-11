import type { XmlElement } from 'ag-grid-community';

import cellStyleFactory from './cellStyle';
import type { OoxmlNamedStyle } from './styleTypes';

const cellStylesFactory = {
    getTemplate(cellStyles: OoxmlNamedStyle[]): XmlElement {
        return {
            name: 'cellStyles',
            properties: {
                rawMap: {
                    count: cellStyles.length,
                },
            },
            children: cellStyles.map((cellStyle) => cellStyleFactory.getTemplate(cellStyle)),
        };
    },
};

export default cellStylesFactory;
