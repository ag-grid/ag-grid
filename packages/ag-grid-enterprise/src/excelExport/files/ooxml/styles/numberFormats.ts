import type { XmlElement } from 'ag-grid-community';

import numberFormatFactory from './numberFormat';
import type { OoxmlNumberFormat } from './styleTypes';

const numberFormatsFactory = {
    getTemplate(numberFormats: OoxmlNumberFormat[]): XmlElement {
        return {
            name: 'numFmts',
            properties: {
                rawMap: {
                    count: numberFormats.length,
                },
            },
            children: numberFormats.map((numberFormat) => numberFormatFactory.getTemplate(numberFormat)),
        };
    },
};

export default numberFormatsFactory;
