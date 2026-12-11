import type { XmlElement } from 'ag-grid-community';

import fillFactory from './fill';
import type { OoxmlFill } from './styleTypes';

const fillsFactory = {
    getTemplate(fills: OoxmlFill[]): XmlElement {
        return {
            name: 'fills',
            properties: {
                rawMap: {
                    count: fills.length,
                },
            },
            children: fills.map((fill) => fillFactory.getTemplate(fill)),
        };
    },
};

export default fillsFactory;
