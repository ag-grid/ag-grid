import type { XmlTreeElement } from '../../../assets/xmlFactory';
import type { CellProtection } from '../../../worksheetStyle';

const protectionFactory = {
    getTemplate(protection: CellProtection): XmlTreeElement {
        const locked = protection.protected === false ? 0 : 1;
        const hidden = protection.hideFormula === true ? 1 : 0;
        return {
            name: 'protection',
            properties: {
                rawMap: {
                    hidden,
                    locked,
                },
            },
        };
    },
};

export default protectionFactory;
