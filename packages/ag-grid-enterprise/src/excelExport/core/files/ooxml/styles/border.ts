import type { XmlTreeElement } from '../../../assets/xmlFactory';
import { ARGB_BLACK } from './styleMapping';
import type { OoxmlBorders } from './styleTypes';

const getBorderColor = (color?: string): XmlTreeElement => {
    return {
        name: 'color',
        properties: {
            rawMap: {
                rgb: color || ARGB_BLACK,
            },
        },
    };
};

const borderFactory = {
    getTemplate(border: OoxmlBorders): XmlTreeElement {
        const { left, right, top, bottom, diagonal } = border;
        const leftChildren = left ? [getBorderColor(left.color)] : undefined;
        const rightChildren = right ? [getBorderColor(right.color)] : undefined;
        const topChildren = top ? [getBorderColor(top.color)] : undefined;
        const bottomChildren = bottom ? [getBorderColor(bottom.color)] : undefined;
        const diagonalChildren = diagonal ? [getBorderColor(diagonal.color)] : undefined;
        return {
            name: 'border',
            children: [
                {
                    name: 'left',
                    properties: { rawMap: { style: left?.style } },
                    children: leftChildren,
                },
                {
                    name: 'right',
                    properties: { rawMap: { style: right?.style } },
                    children: rightChildren,
                },
                {
                    name: 'top',
                    properties: { rawMap: { style: top?.style } },
                    children: topChildren,
                },
                {
                    name: 'bottom',
                    properties: { rawMap: { style: bottom?.style } },
                    children: bottomChildren,
                },
                {
                    name: 'diagonal',
                    properties: { rawMap: { style: diagonal?.style } },
                    children: diagonalChildren,
                },
            ],
        };
    },
};

export default borderFactory;
