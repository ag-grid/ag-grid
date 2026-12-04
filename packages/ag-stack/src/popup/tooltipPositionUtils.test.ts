import { findBestPlacement } from './popupPositionUtils';
import type { TooltipPosition } from './tooltipPositionUtils';
import { findTooltipPosition, findTooltipSidePlacement } from './tooltipPositionUtils';

describe('tooltip placement', () => {
    const reference = { top: 200, left: 200, right: 300, bottom: 280 };
    const size = { width: 80, height: 40 };
    const bounds = { width: 600, height: 600 };
    const options = { offset: 6, enableRtl: false, arrowPadding: 8 };

    test.each<[TooltipPosition, number, number]>([
        ['top', 210, 154],
        ['top-start', 206, 154],
        ['top-end', 214, 154],
        ['bottom', 210, 286],
        ['bottom-start', 206, 286],
        ['bottom-end', 214, 286],
        ['left', 114, 220],
        ['left-start', 114, 206],
        ['left-end', 114, 234],
        ['right', 306, 220],
        ['right-start', 306, 206],
        ['right-end', 306, 234],
    ])('aligns %s', (position, x, y) => {
        expect(findTooltipPosition(reference, size, bounds, { ...options, position })).toMatchObject({
            x,
            y,
            position,
        });
    });

    test.each<[TooltipPosition, number, number]>([
        ['top-start', 213, 153],
        ['top', 210, 153],
        ['bottom-end', 207, 287],
        ['left-start', 107, 207],
        ['right', 313, 220],
        ['right-end', 313, 233],
    ])('uses separate offsets for %s', (position, x, y) => {
        expect(
            findTooltipPosition(reference, size, bounds, {
                ...options,
                position,
                offset: { vertical: 7, horizontal: 13 },
            })
        ).toMatchObject({ x, y, position });
    });

    test('zero removes both offsets and an unset offset uses six pixels on both axes', () => {
        expect(
            findTooltipPosition(reference, size, bounds, { ...options, position: 'top-start', offset: 0 })
        ).toMatchObject({ x: 200, y: 160, arrowOffset: 15 });
        expect(
            findTooltipPosition(reference, size, bounds, { ...options, position: 'top-start', offset: undefined })
        ).toEqual(findTooltipPosition(reference, size, bounds, { ...options, position: 'top-start' }));
    });

    test('clamps an inset at the viewport edge while keeping the arrow aimed at the target', () => {
        expect(
            findTooltipPosition({ top: 200, bottom: 280, left: 520, right: 600 }, size, bounds, {
                ...options,
                position: 'top-start',
                offset: { vertical: 7, horizontal: 13 },
            })
        ).toEqual({ x: 520, y: 153, position: 'top-start', arrowOffset: 28 });
    });

    test.each<[TooltipPosition, TooltipPosition, typeof reference]>([
        ['top-start', 'bottom-start', { top: 0, left: 200, right: 300, bottom: 80 }],
        ['bottom-end', 'top-end', { top: 520, left: 200, right: 300, bottom: 600 }],
        ['left', 'right', { top: 200, left: 0, right: 100, bottom: 280 }],
        ['right', 'left', { top: 200, left: 500, right: 600, bottom: 280 }],
    ])('flips %s to %s', (position, opposite, rect) => {
        expect(findTooltipPosition(rect, size, bounds, { ...options, position }).position).toBe(opposite);
    });

    test('flips above a pointer instead of clamping over it', () => {
        const pointer = { top: 590, bottom: 590, left: 250, right: 250 };
        expect(findTooltipPosition(pointer, size, bounds, { ...options, position: 'bottom-start' })).toMatchObject({
            position: 'top-start',
            x: 256,
            y: 544,
        });
    });

    test('shifts along the side and updates the arrow offset', () => {
        const edge = { top: 200, bottom: 280, left: 0, right: 50 };
        expect(findTooltipPosition(edge, size, bounds, { ...options, position: 'top-end' })).toEqual({
            position: 'top-end',
            x: 0,
            y: 154,
            arrowOffset: 29,
        });
    });

    test('uses the side with more room when neither side fits', () => {
        const rect = { top: 30, bottom: 40, left: 50, right: 100 };
        expect(
            findTooltipPosition(
                rect,
                { width: 80, height: 70 },
                { width: 200, height: 100 },
                {
                    ...options,
                    position: 'top-start',
                }
            ).position
        ).toBe('bottom-start');
    });

    test.each([20, 90])("uses each placement's dimensions when the opposite height is %s", (height) => {
        const measure = vi.fn((position: TooltipPosition) => ({
            width: position === 'top-end' ? 80 : 120,
            height: position === 'top-end' ? 40 : height,
        }));
        const result = findTooltipPosition(
            { top: 30, bottom: 40, left: 100, right: 150 },
            measure,
            { width: 200, height: 100 },
            { ...options, position: 'top-end' }
        );
        expect(result).toMatchObject(
            height === 20
                ? { position: 'bottom-end', x: 24, y: 46, arrowOffset: 105 }
                : { position: 'top-end', x: 64, y: 0, arrowOffset: 65 }
        );
        expect(measure).toHaveBeenCalledTimes(2);
    });

    test('preserves the gap rather than squeezing it to keep the preferred side', () => {
        const rect = { top: 60, bottom: 80, left: 50, right: 100 };
        expect(
            findTooltipPosition(
                rect,
                { width: 80, height: 20 },
                { width: 200, height: 100 },
                {
                    ...options,
                    position: 'bottom-start',
                }
            ).position
        ).toBe('top-start');
    });

    test('mirrors start/end horizontally in RTL, without changing physical left/right', () => {
        expect(
            findTooltipPosition(reference, size, bounds, { ...options, position: 'top-start', enableRtl: true })
        ).toEqual({
            x: 214,
            y: 154,
            position: 'top-start',
            arrowOffset: 65,
        });
        expect(
            findTooltipPosition(reference, size, bounds, { ...options, position: 'left-start', enableRtl: true })
        ).toEqual({
            x: 114,
            y: 206,
            position: 'left-start',
            arrowOffset: 15,
        });
    });

    test('centres the arrow on small targets and keeps it clear of corners after shifting', () => {
        const small = { top: 200, bottom: 220, left: 200, right: 210 };
        expect(findTooltipPosition(small, size, bounds, { ...options, position: 'top-start' }).arrowOffset).toBe(8);
        expect(findTooltipPosition(small, size, bounds, { ...options, position: 'top' }).arrowOffset).toBe(40);
    });

    test('defaults to the first placement when no placement fits', () => {
        expect(
            findBestPlacement(
                { top: 10, left: 10, right: 90, bottom: 90 },
                { width: 320, height: 220 },
                { width: 100, height: 100 },
                ['tl-tr', 'tr-tl'],
                0
            )
        ).toEqual({
            x: 0,
            y: 0,
            alignment: 'tl-tr',
        });
    });
});

describe('tooltip side placement', () => {
    // Two stacked inputs 200px wide; the source is the first.
    const from = { top: 100, bottom: 130, left: 400, right: 600 };
    const group = { top: 100, bottom: 170, left: 400, right: 600 };
    const placement = { maxWidth: 300, minWidth: 200 };
    const place = (
        reference: typeof from,
        boundsWidth: number,
        naturalWidth: number,
        position: 'left' | 'right' = 'right'
    ) =>
        findTooltipSidePlacement(reference, group, boundsWidth, {
            position,
            offset: 6,
            placement,
            measureWidth: (maxWidth) => Math.min(naturalWidth, maxWidth),
        });

    test('sits beside the source, capped at the maximum width', () => {
        expect(place(from, 1200, 400)).toEqual({ position: 'right', reference: from, maxWidth: 300 });
        expect(place(from, 1200, 400, 'left')).toEqual({ position: 'left', reference: from, maxWidth: 300 });
    });

    test('wraps within the space beside the source when it is at least the minimum width', () => {
        expect(place(from, 850, 300)).toEqual({ position: 'right', reference: from, maxWidth: 244 });
    });

    test('keeps a short message beside the source in less than the minimum width', () => {
        expect(place(from, 750, 120)).toEqual({ position: 'right', reference: from, maxWidth: 144 });
    });

    test('tries the opposite side when a wrapping message has less than the minimum width', () => {
        expect(place(from, 750, 300)).toEqual({ position: 'left', reference: from, maxWidth: 300 });
        expect(place(from, 750, 300, 'left')).toEqual({ position: 'left', reference: from, maxWidth: 300 });
    });

    test.each([
        { boundsWidth: 1200, rightWidth: 400, leftWidth: 400, expectedPosition: 'right' },
        { boundsWidth: 850, rightWidth: 280, leftWidth: 280, expectedPosition: 'left' },
        { boundsWidth: 850, rightWidth: 400, leftWidth: 400, expectedPosition: 'top-start' },
        { boundsWidth: 850, rightWidth: 280, leftWidth: 400, expectedPosition: 'top-start' },
    ])(
        'places a custom tooltip ($rightWidth right / $leftWidth left) at $expectedPosition within $boundsWidth',
        ({ boundsWidth, rightWidth, leftWidth, expectedPosition }) => {
            const result = findTooltipSidePlacement(from, group, boundsWidth, {
                position: 'right',
                offset: 6,
                placement,
                measureWidth: (_maxWidth, position) => (position === 'right' ? rightWidth : leftWidth),
            });
            expect(result.position).toBe(expectedPosition);
        }
    );

    test('falls back to the group edge nearest the source, keeping the arrow on the source', () => {
        const narrow = { top: 100, bottom: 130, left: 100, right: 300 };
        const narrowTo = { top: 140, bottom: 170, left: 100, right: 300 };
        const narrowGroup = { top: 100, bottom: 170, left: 100, right: 300 };
        const fallback = (reference: typeof from) =>
            findTooltipSidePlacement(reference, narrowGroup, 400, {
                position: 'right',
                offset: 6,
                placement,
                measureWidth: (maxWidth) => maxWidth,
            });
        expect(fallback(narrow)).toEqual({
            position: 'top-start',
            reference: { top: 100, bottom: 170, left: 100, right: 300 },
            maxWidth: 300,
        });
        expect(fallback(narrowTo)).toEqual({
            position: 'bottom-start',
            reference: { top: 100, bottom: 170, left: 100, right: 300 },
            maxWidth: 300,
        });
    });
});
