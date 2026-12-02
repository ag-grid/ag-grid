import { isPointInTooltipGap } from './tooltipHoverGap';

describe('tooltip hover gap', () => {
    const source = { left: 0, right: 300, top: 100, bottom: 140 };
    const tooltip = { left: 6, right: 86, top: 60, bottom: 94 };

    test('starts a diagonal crossing at the departure point and excludes sideways movement', () => {
        const departure = { x: 290, y: 99, fromTooltip: false };
        expect(isPointInTooltipGap(290, 99, departure, source, tooltip, true)).toBe(true);
        expect(isPointInTooltipGap(150, 96.5, departure, source, tooltip, true)).toBe(true);
        expect(isPointInTooltipGap(192, 90, departure, source, tooltip, true)).toBe(true);
        expect(isPointInTooltipGap(370, 99, departure, source, tooltip, true)).toBe(false);
        expect(isPointInTooltipGap(290, 96.5, departure, source, tooltip, true)).toBe(false);
        expect(isPointInTooltipGap(150, 145, departure, source, tooltip, true)).toBe(false);
    });

    test('protects the return trip from the tooltip towards the source', () => {
        const departure = { x: 50, y: 95, fromTooltip: true };
        expect(isPointInTooltipGap(50, 95, departure, source, tooltip, true)).toBe(true);
        expect(isPointInTooltipGap(100, 98, departure, source, tooltip, true)).toBe(true);
        expect(isPointInTooltipGap(290, 96, departure, source, tooltip, true)).toBe(false);
    });

    test('uses the placement axis when the tooltip is separated on both axes', () => {
        const right = { left: 310, right: 400, top: 150, bottom: 190 };
        const departure = { x: 301, y: 130, fromTooltip: false };
        expect(isPointInTooltipGap(301, 130, departure, source, right, false)).toBe(true);
        expect(isPointInTooltipGap(306, 160, departure, source, right, false)).toBe(true);
        expect(isPointInTooltipGap(306, 100, departure, source, right, false)).toBe(false);
    });

    test('does not protect overlapping or unmeasurable rectangles', () => {
        const departure = { x: 100, y: 110, fromTooltip: false };
        expect(isPointInTooltipGap(100, 110, departure, source, source, true)).toBe(false);
        expect(isPointInTooltipGap(100, 110, departure, { ...source, right: 0 }, tooltip, true)).toBe(false);
    });
});
