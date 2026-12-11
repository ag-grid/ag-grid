import type { ExcelAlignment, ExcelOOXMLTemplate, ExcelProtection, XmlElement } from 'ag-grid-community';

import alignmentFactory from './alignment';
import protectionFactory from './protection';

const xfFactory: ExcelOOXMLTemplate = {
    getTemplate(xf: Xf) {
        const { alignment, borderId, fillId, fontId, numFmtId, protection, quotePrefix, xfId } = xf;
        const children: XmlElement[] = [];
        if (alignment) {
            children.push(alignmentFactory.getTemplate(alignment));
        }

        if (protection) {
            children.push(protectionFactory.getTemplate(protection));
        }

        return {
            name: 'xf',
            properties: {
                rawMap: {
                    applyAlignment: alignment ? 1 : undefined,
                    applyProtection: protection ? 1 : undefined,
                    applyBorder: borderId ? 1 : undefined,
                    applyFill: fillId ? 1 : undefined,
                    borderId,
                    fillId,
                    applyFont: fontId ? 1 : undefined,
                    fontId,
                    applyNumberFormat: numFmtId ? 1 : undefined,
                    numFmtId,
                    quotePrefix: quotePrefix ? 1 : undefined,
                    xfId,
                },
            },
            children: children.length ? children : undefined,
        };
    },
};

export default xfFactory;

export interface Xf {
    alignment?: ExcelAlignment;
    borderId: number;
    fillId: number;
    fontId: number;
    numFmtId: number;
    quotePrefix?: number;
    xfId?: number;
    protection?: ExcelProtection;
}

export const getXfKey = (xf: Xf): string => {
    const { alignment, protection } = xf;
    return JSON.stringify([
        xf.borderId,
        xf.fillId,
        xf.fontId,
        xf.numFmtId,
        xf.xfId,
        xf.quotePrefix,
        alignment
            ? [
                  alignment.horizontal,
                  alignment.indent,
                  alignment.readingOrder,
                  alignment.rotate,
                  alignment.shrinkToFit,
                  alignment.vertical,
                  alignment.wrapText,
              ]
            : null,
        protection ? [protection.protected, protection.hideFormula] : null,
    ]);
};
