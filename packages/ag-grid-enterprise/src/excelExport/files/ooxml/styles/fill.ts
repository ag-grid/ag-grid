import type { XmlTreeElement } from '../../../assets/xmlFactory';
import type { OoxmlFill } from './styleTypes';

const fillFactory = {
    getTemplate(fill: OoxmlFill): XmlTreeElement {
        const { patternType, fgTheme, fgTint, fgRgb, bgRgb, bgIndexed } = fill;
        const pf: XmlTreeElement = {
            name: 'patternFill',
            properties: {
                rawMap: {
                    patternType,
                },
            },
        };

        if (fgTheme || fgTint || fgRgb) {
            pf.children = [
                {
                    name: 'fgColor',
                    properties: {
                        rawMap: {
                            theme: fgTheme,
                            tint: fgTint,
                            rgb: fgTheme ? undefined : fgRgb,
                        },
                    },
                },
            ];
        }

        if (bgIndexed || bgRgb) {
            pf.children ??= [];
            pf.children.push({
                name: 'bgColor',
                properties: {
                    rawMap: {
                        indexed: bgRgb ? undefined : bgIndexed,
                        rgb: bgRgb,
                    },
                },
            });
        }

        return {
            name: 'fill',
            children: [pf],
        };
    },
};

export default fillFactory;
