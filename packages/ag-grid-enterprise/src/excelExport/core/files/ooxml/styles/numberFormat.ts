import { _escapeString, _splitBracketed } from 'ag-stack/core';

import type { XmlTreeElement } from '../../../assets/xmlFactory';
import type { OoxmlNumberFormat } from './styleTypes';

function prepareString(str: string): string {
    const split = _splitBracketed(str);

    for (let i = 0; i < split.length; i++) {
        // excel formulas require symbols to be escaped. Excel also requires $ to be
        // placed in quotes but only when the $ is not wrapped inside of square brackets.
        let currentString = split[i];
        if (!currentString.length) {
            continue;
        }
        if (!currentString.startsWith('[')) {
            currentString = currentString.replace(/\$/g, '"$"');
        }

        split[i] = _escapeString(currentString) as string;
    }

    return split.join('');
}

const numberFormatFactory = {
    getTemplate(numberFormat: OoxmlNumberFormat): XmlTreeElement {
        let { formatCode, numFmtId } = numberFormat;

        if (formatCode.length) {
            formatCode = prepareString(formatCode);
        }

        return {
            name: 'numFmt',
            properties: {
                rawMap: {
                    formatCode,
                    numFmtId,
                },
            },
        };
    },
};

export default numberFormatFactory;
