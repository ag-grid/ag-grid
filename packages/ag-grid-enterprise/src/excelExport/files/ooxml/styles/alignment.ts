import type { ExcelAlignment } from 'ag-grid-community';

import type { XmlTreeElement } from '../../../assets/xmlFactory';

const horizontalAlignments: Record<NonNullable<ExcelAlignment['horizontal']>, string> = {
    Automatic: 'general',
    Left: 'left',
    Center: 'center',
    Right: 'right',
    Fill: 'fill',
    Justify: 'justify',
    CenterAcrossSelection: 'centerContinuous',
    Distributed: 'distributed',
    JustifyDistributed: 'justify',
};

const verticalAlignments: Record<NonNullable<ExcelAlignment['vertical']>, string | undefined> = {
    Automatic: undefined,
    Top: 'top',
    Bottom: 'bottom',
    Center: 'center',
    Justify: 'justify',
    Distributed: 'distributed',
    JustifyDistributed: 'justify',
};

const getReadingOrderId = (readingOrder: string): number => {
    const order = ['Context', 'LeftToRight', 'RightToLeft'];
    const pos = order.indexOf(readingOrder);
    return Math.max(pos, 0);
};

const alignmentFactory = {
    getTemplate(alignment: ExcelAlignment): XmlTreeElement {
        const { horizontal, indent, readingOrder, rotate, shrinkToFit, vertical, wrapText } = alignment;

        return {
            name: 'alignment',
            properties: {
                rawMap: {
                    // Unknown JavaScript values use General; an omitted alignment stays unset.
                    horizontal: horizontal && (horizontalAlignments[horizontal] ?? 'general'),
                    indent,
                    readingOrder: readingOrder && getReadingOrderId(readingOrder),
                    textRotation: rotate,
                    shrinkToFit,
                    vertical: vertical && verticalAlignments[vertical],
                    wrapText,
                },
            },
        };
    },
};

export default alignmentFactory;
