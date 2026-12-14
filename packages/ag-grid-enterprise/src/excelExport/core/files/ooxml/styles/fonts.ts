import type { XmlTreeElement } from '../../../assets/xmlFactory';
import fontFactory from './font';
import type { OoxmlFont } from './styleTypes';

const fontsFactory = {
    getTemplate(fonts: OoxmlFont[]): XmlTreeElement {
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
