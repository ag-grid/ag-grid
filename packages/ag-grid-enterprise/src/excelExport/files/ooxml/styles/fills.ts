import type { XmlTreeElement } from '../../../assets/xmlFactory';
import fillFactory from './fill';
import type { OoxmlFill } from './styleTypes';

const fillsFactory = {
    getTemplate(fills: OoxmlFill[]): XmlTreeElement {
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
