import type { XmlElement } from 'ag-grid-community';

import fontFactory from './font';
import type { OoxmlFont } from './styleTypes';

const fontsFactory = {
    getTemplate(fonts: OoxmlFont[]): XmlElement {
        return {
            name: 'fonts',
            properties: {
                rawMap: {
                    count: fonts.length,
                },
            },
            children: fonts.map((font) => fontFactory.getTemplate(font)),
        };
    },
};

export default fontsFactory;
