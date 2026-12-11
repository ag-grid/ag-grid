import type { XmlElement } from 'ag-grid-community';

import type { OoxmlCellFormat } from './styleTypes';
import xfFactory from './xf';

const cellStylesXfsFactory = {
    getTemplate(xfs: OoxmlCellFormat[]): XmlElement {
        return {
            name: 'cellStyleXfs',
            properties: {
                rawMap: {
                    count: xfs.length,
                },
            },
            children: xfs.map((xf) => xfFactory.getTemplate(xf)),
        };
    },
};

export default cellStylesXfsFactory;
