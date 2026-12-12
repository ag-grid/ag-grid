import type { XmlTreeElement } from '../../assets/xmlFactory';
import sheetFactory from './sheet';

const sheetsFactory = {
    getTemplate(names: string[]): XmlTreeElement {
        return {
            name: 'sheets',
            children: names.map((sheet, idx) => sheetFactory.getTemplate(sheet, idx)),
        };
    },
};

export default sheetsFactory;
