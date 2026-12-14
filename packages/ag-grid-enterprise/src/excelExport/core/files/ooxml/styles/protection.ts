import type { ExcelProtection } from 'ag-grid-community';

import type { XmlTreeElement } from '../../../assets/xmlFactory';

const protectionFactory = {
    getTemplate(protection: Partial<ExcelProtection>): XmlTreeElement {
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
