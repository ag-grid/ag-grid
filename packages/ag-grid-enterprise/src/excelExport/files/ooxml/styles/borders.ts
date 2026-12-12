import type { XmlTreeElement } from '../../../assets/xmlFactory';
import borderFactory from './border';
import type { OoxmlBorders } from './styleTypes';

const bordersFactory = {
    getTemplate(borders: OoxmlBorders[]): XmlTreeElement {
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
