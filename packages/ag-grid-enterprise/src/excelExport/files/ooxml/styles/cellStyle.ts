import type { XmlTreeElement } from '../../../assets/xmlFactory';
import type { OoxmlNamedStyle } from './styleTypes';

const borderFactory = {
    getTemplate(cellStyle: OoxmlNamedStyle): XmlTreeElement {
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
