import type { ExcelImage } from 'ag-grid-community';

import type { ResolvedWorksheet } from '../workbookTypes';
import { resolveExcelImages } from './excelImage';

const image: ExcelImage = { id: 'logo', base64: '', imageType: 'png' };
const worksheet: ResolvedWorksheet = {
    name: 'Images',
    table: {
        columns: [{ width: 75 }, { width: 100 }],
        rows: [{ cells: [], height: 30 }, { cells: [], height: 15 }, { cells: [] }],
    },
};
const emu = (pixels: number) => Math.round(pixels * 9525);

describe('Excel image layout', () => {
    test('resolves dimensions and offsets across exported cells and beyond populated columns', () => {
        const source: ExcelImage = {
            ...image,
            width: 150,
            height: 35,
            position: { column: 2, row: 2, offsetX: 10, offsetY: 5, colSpan: 2, rowSpan: 2 },
        };
        const copy = structuredClone(source);

        expect(resolveExcelImages([source], worksheet)[0].box).toEqual({
            from: { col: 1, row: 1, offsetX: emu(10), offsetY: emu(5) },
            to: { col: 2, row: 2, offsetX: emu(62), offsetY: emu(20) },
            x: emu(80),
            y: emu(45),
            width: emu(150),
            height: emu(35),
        });
        expect(source).toEqual(copy);
    });

    test.each([{}, { width: 20 }, { height: 10 }, { width: 20, height: 10, fitCell: true }])(
        'fits the cell with inset offsets when dimensions are omitted or fitCell is set: %j',
        (dimensions) => {
            const [resolved] = resolveExcelImages(
                [{ ...image, ...dimensions, position: { offsetX: 5, offsetY: 3 } }],
                worksheet
            );

            expect(resolved.box).toEqual({
                from: { col: 0, row: 0, offsetX: emu(5), offsetY: emu(3) },
                to: { col: 1, row: 1, offsetX: 0, offsetY: 0 },
                x: emu(5),
                y: emu(3),
                width: emu(65),
                height: emu(37),
            });
        }
    );

    test('ignores fit offsets that would leave no room on an axis', () => {
        const [resolved] = resolveExcelImages(
            [{ ...image, fitCell: true, width: 20, height: 12, position: { offsetX: 70, offsetY: 50 } }],
            worksheet
        );
        expect(resolved.box.from).toEqual({ col: 0, row: 0, offsetX: 0, offsetY: 0 });
        expect(resolved.box.to).toEqual({ col: 1, row: 1, offsetX: 0, offsetY: 0 });
        expect(resolved.box.width).toBe(emu(70));
        expect(resolved.box.height).toBe(emu(40));
    });

    test('preserves explicit boundaries on either side of zero-height rows', () => {
        const rows = [{ cells: [], height: 30 }, { cells: [], height: 0 }, { cells: [] }];
        const [before, at, after] = resolveExcelImages(
            [image, { ...image, width: 20, height: 12, position: { row: 2 } }, { ...image, position: { row: 3 } }],
            { ...worksheet, table: { ...worksheet.table, rows } }
        );
        expect(before.box.to.row).toBe(1);
        expect(at.box.from.row).toBe(1);
        expect(after.box.from.row).toBe(2);
    });

    test('normalises exact cell boundaries and offsets extending beyond the starting cell', () => {
        const [resolved] = resolveExcelImages(
            [{ ...image, width: 98, height: 20, position: { offsetX: 70, offsetY: 40 } }],
            worksheet
        );

        expect(resolved.box.from).toEqual({ col: 1, row: 1, offsetX: 0, offsetY: 0 });
        expect(resolved.box.to).toEqual({ col: 2, row: 2, offsetX: 0, offsetY: 0 });
    });

    test('keeps nominal geometry for hidden rows so images can follow outline collapse and expansion', () => {
        const hidden: ResolvedWorksheet = {
            ...worksheet,
            table: { ...worksheet.table, rows: worksheet.table.rows.map((row) => ({ ...row, hidden: true })) },
        };
        const images: ExcelImage[] = [{ ...image, positioning: 'moveAndResize', position: { row: 2 } }];

        expect(resolveExcelImages(images, hidden)).toEqual(resolveExcelImages(images, worksheet));
    });

    test('uses worksheet defaults beyond populated rows without accumulating rounding error', () => {
        const [resolved] = resolveExcelImages([{ ...image, position: { row: 100003, column: 10003 } }], worksheet);

        expect(resolved.box.from).toEqual({ col: 10002, row: 100002, offsetX: 0, offsetY: 0 });
        expect(resolved.box.to).toEqual({ col: 10003, row: 100003, offsetX: 0, offsetY: 0 });
        expect(resolved.box.height).toBe(16 * 12700);
        expect(resolved.box.width).toBe(emu(75));
    });

    test('resolves each placement independently when an image object is reused', () => {
        const source = Object.freeze({ ...image, width: 20, height: 10, position: Object.freeze({ row: 2 }) });
        const [first, second] = resolveExcelImages([source, source], worksheet);

        expect(first).toEqual(second);
        expect(first).not.toBe(second);
        expect(first.position).not.toBe(source.position);
        expect(first.box).not.toBe(second.box);
    });
});
