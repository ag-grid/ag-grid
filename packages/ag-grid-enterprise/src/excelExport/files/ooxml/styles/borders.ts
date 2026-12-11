import type { XmlElement } from 'ag-grid-community';

import borderFactory from './border';
import type { OoxmlBorders } from './styleTypes';

const bordersFactory = {
    getTemplate(borders: OoxmlBorders[]): XmlElement {
        return {
            name: 'borders',
            properties: {
                rawMap: {
                    count: borders.length,
                },
            },
            children: borders.map((border) => borderFactory.getTemplate(border)),
        };
    },
};

export default bordersFactory;
