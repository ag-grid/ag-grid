import type { XmlTreeElement } from '../../assets/xmlFactory';
import alignmentFactory from './alignment';
import protectionFactory from './protection';
import type { OoxmlCellFormat } from './styleTypes';

const xfFactory = {
    getTemplate(xf: OoxmlCellFormat): XmlTreeElement {
        const { alignment, borderId, fillId, fontId, numFmtId, protection, quotePrefix, xfId } = xf;
        const children: XmlTreeElement[] = [];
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

/** Returns a stable key for deduplicating cell formats independently of object property order. */
export const getXfKey = (xf: OoxmlCellFormat): string => {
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
