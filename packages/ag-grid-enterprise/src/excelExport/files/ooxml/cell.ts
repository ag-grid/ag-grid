import { _escapeString } from 'ag-stack';

import { replaceInvisibleCharacters } from '../../assets/excelUtils';
import type { XmlTreeElement } from '../../assets/xmlFactory';
import type { WorksheetCell } from '../../workbookTypes';

const cellFactory = {
    getTemplate(config: WorksheetCell, styleIds: ReadonlyMap<string, number>): XmlTreeElement {
        const { ref, data, styleId } = config;
        const { type, value } = data ?? { type: 'empty', value: null };
        const cellType = type === 'f' ? 'str' : type;

        const obj = {
            name: 'c',
            properties: {
                rawMap: {
                    r: ref,
                    t: cellType === 'empty' ? undefined : cellType,
                    s: styleId ? (styleIds.get(styleId) ?? 0) : undefined,
                },
            },
        };

        if (type === 'empty') {
            return obj;
        }

        let children;

        if (type === 'f') {
            children = [
                {
                    name: 'f',
                    textNode: _escapeString(replaceInvisibleCharacters(value)),
                },
            ];
        } else if (type === 'inlineStr') {
            children = [
                {
                    name: 'is',
                    children: [
                        {
                            name: 't',
                            textNode: _escapeString(replaceInvisibleCharacters(value)),
                        },
                    ],
                },
            ];
        } else {
            children = [
                {
                    name: 'v',
                    textNode:
                        type === 'n' || type === 's' || value == null
                            ? value
                            : _escapeString(replaceInvisibleCharacters(String(value))),
                },
            ];
        }

        return { ...obj, children };
    },
};

export default cellFactory;
