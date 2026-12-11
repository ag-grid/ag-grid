import { _escapeString } from 'ag-stack';

import type { ExcelCell, XmlElement } from 'ag-grid-community';

import { replaceInvisibleCharacters } from '../../assets/excelUtils';
import type { Stylesheet } from './styles/stylesheet';

const convertLegacyType = (type: string): string => {
    const t = type.charAt(0).toLowerCase();

    return t === 's' ? 'inlineStr' : t;
};

const cellFactory = {
    getTemplate(config: ExcelCell, idx: number, currentSheet: number, styles: Stylesheet): XmlElement {
        const { ref, data, styleId } = config;
        const { type, value } = data ?? { type: 'empty', value: null };
        let convertedType: string = type;

        if (type === 'f') {
            convertedType = 'str';
        } else if (type.charAt(0) === type.charAt(0).toUpperCase()) {
            convertedType = convertLegacyType(type);
        }

        const obj = {
            name: 'c',
            properties: {
                rawMap: {
                    r: ref,
                    t: convertedType === 'empty' ? undefined : convertedType,
                    s: styleId ? styles.getStyleId(styleId as string, currentSheet) : undefined,
                },
            },
        };

        if (convertedType === 'empty') {
            return obj;
        }

        let children;

        if (convertedType === 'str' && type === 'f') {
            children = [
                {
                    name: 'f',
                    textNode: _escapeString(replaceInvisibleCharacters(value)),
                },
            ];
        } else if (convertedType === 'inlineStr') {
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
                    textNode: value,
                },
            ];
        }

        return { ...obj, children };
    },
};

export default cellFactory;
