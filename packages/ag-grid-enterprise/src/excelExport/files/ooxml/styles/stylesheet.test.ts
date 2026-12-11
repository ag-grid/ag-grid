import type { ExcelStyle } from 'ag-grid-community';

import { createXml } from '../../../assets/xmlFactory';
import type { WorksheetStyle } from '../../../workbookTypes';
import { Stylesheet } from './stylesheet';

describe('Stylesheet', () => {
    test('initialises OOXML defaults and applies font-size fallback without changing registered fonts', () => {
        const stylesheet = new Stylesheet();

        expect(stylesheet.getStyleId('missing', 1)).toBe(0);
        expect(
            stylesheet.getTemplate(11).children?.map(({ name, properties }) => [name, properties?.rawMap?.count])
        ).toEqual([
            ['numFmts', 0],
            ['fonts', 1],
            ['fills', 2],
            ['borders', 1],
            ['cellStyleXfs', 1],
            ['cellXfs', 1],
            ['cellStyles', 1],
            ['tableStyles', 0],
        ]);

        stylesheet.registerStyles(
            [
                { id: 'theme', font: { fontName: 'Calibri', family: 'Swiss' } },
                { id: 'implicit', font: { fontName: 'Arial' } },
                { id: 'explicit', font: { fontName: 'Arial', size: 22 } },
            ],
            1
        );

        for (const size of [11, 14, 11]) {
            const template = stylesheet.getTemplate(size);
            const fonts = template.children!.find((child) => child.name === 'fonts')!.children!;
            expect(fonts).toHaveLength(3);
            expect(
                fonts.map((font) => font.children!.find((child) => child.name === 'sz')!.properties!.rawMap!.val)
            ).toEqual([size, size, 22]);

            const xml = createXml(template);
            expect(xml).toContain('<color theme="1"/>');
            expect(xml).toContain('<scheme val="minor"/>');
            expect(xml).toContain('<cellStyle builtinId="0" name="Normal" xfId="0"/>');
            expect(xml).toContain('defaultPivotStyle="PivotStyleLight16"');
            expect(xml).toContain('defaultTableStyle="TableStyleMedium2"');
        }
    });

    test('keeps interleaved registries and their style components independent', () => {
        const first = new Stylesheet();
        const firstStyle: ExcelStyle = {
            id: 'shared',
            font: { fontName: 'Arial', color: '#112233' },
            interior: { pattern: 'Solid', color: '#112233' },
            borders: { borderBottom: { lineStyle: 'Continuous', weight: 1, color: '#112233' } },
            numberFormat: { format: '0.0000' },
        };
        first.registerStyles([firstStyle, { ...firstStyle, id: 'first-only' }], 1);
        const firstTemplate = first.getTemplate(11);

        const second = new Stylesheet();
        const secondStyle: ExcelStyle = {
            id: 'shared',
            font: { fontName: 'Courier New', color: '#445566' },
            interior: { pattern: 'Solid', color: '#445566' },
            borders: { borderTop: { lineStyle: 'Double', color: '#445566' } },
            numberFormat: { format: '0.00000' },
        };
        second.registerStyles([secondStyle, { ...secondStyle, id: 'second-only' }], 1);
        const secondTemplate = second.getTemplate(16);

        expect(first.getTemplate(11)).toEqual(firstTemplate);
        expect(first.getStyleId('shared', 1)).toBe(1);
        expect(first.getStyleId('first-only', 1)).toBe(1);
        expect(first.getStyleId('second-only', 1)).toBe(0);
        expect(second.getStyleId('shared', 1)).toBe(1);
        expect(second.getStyleId('second-only', 1)).toBe(1);
        expect(second.getStyleId('first-only', 1)).toBe(0);

        first.registerStyles([{ id: 'later', font: { italic: true } }], 2);

        expect(first.getStyleId('later', 2)).toBe(2);
        expect(second.getStyleId('later', 2)).toBe(0);
        expect(second.getTemplate(16)).toEqual(secondTemplate);
        expect(secondTemplate.children?.map(({ name, properties }) => [name, properties?.rawMap?.count])).toEqual([
            ['numFmts', 1],
            ['fonts', 2],
            ['fills', 3],
            ['borders', 2],
            ['cellStyleXfs', 1],
            ['cellXfs', 2],
            ['cellStyles', 1],
            ['tableStyles', 0],
        ]);
    });

    test('scopes style names to each sheet while deduplicating equivalent styles and components', () => {
        const stylesheet = new Stylesheet();
        const style: WorksheetStyle = {
            id: 'shared',
            font: { fontName: 'Arial', color: '#112233' },
            interior: { pattern: 'Solid', color: '#112233' },
            borders: { borderBottom: { lineStyle: 'Continuous', weight: 1, color: '#112233' } },
            numberFormat: { format: '0.0000' },
            alignment: { horizontal: 'Right', wrapText: true },
            protection: { protected: false, hideFormula: false },
            quotePrefix: 1,
        };
        stylesheet.registerStyles(
            [
                style,
                { ...style, id: 'alias' },
                { id: 'shared', font: { bold: true } },
                { id: '', font: { bold: true } },
            ],
            1
        );
        stylesheet.registerStyles(
            [
                { id: 'shared', font: { italic: true } },
                { ...style, id: 'alias', font: { fontName: 'Arial', color: 'FF112233' } },
            ],
            2
        );

        expect(stylesheet.getStyleId('shared', 1)).toBe(1);
        expect(stylesheet.getStyleId('shared', 2)).toBe(2);
        expect(stylesheet.getStyleId('alias', 1)).toBe(1);
        expect(stylesheet.getStyleId('alias', 2)).toBe(1);
        expect(stylesheet.getStyleId('', 1)).toBe(0);
        expect(stylesheet.getStyleId('missing', 1)).toBe(0);
        expect(stylesheet.getStyleId('shared', 3)).toBe(0);

        const template = stylesheet.getTemplate(11);
        const cellXfs = template.children!.find((child) => child.name === 'cellXfs')!.children!;
        expect(cellXfs).toHaveLength(3);
        expect(cellXfs[1].properties?.rawMap).toMatchObject({
            fontId: 1,
            fillId: 2,
            borderId: 1,
            numFmtId: 164,
            quotePrefix: 1,
            applyAlignment: 1,
            applyProtection: 1,
        });
        expect(template.children?.map(({ name, properties }) => [name, properties?.rawMap?.count])).toEqual([
            ['numFmts', 1],
            ['fonts', 3],
            ['fills', 3],
            ['borders', 2],
            ['cellStyleXfs', 1],
            ['cellXfs', 3],
            ['cellStyles', 1],
            ['tableStyles', 0],
        ]);
    });

    test('clears all sheets and registered components without restoring defaults or affecting another registry', () => {
        const stylesheet = new Stylesheet();
        const style: ExcelStyle = {
            id: 'discarded',
            font: { bold: true },
            interior: { pattern: 'Solid', color: '#112233' },
            borders: { borderBottom: { lineStyle: 'Continuous', weight: 1 } },
            numberFormat: { format: '0.0000' },
        };
        stylesheet.registerStyles([style], 1);
        stylesheet.registerStyles([{ ...style, id: 'other-sheet' }], 2);

        const other = new Stylesheet();
        other.registerStyles([style], 1);
        const otherTemplate = other.getTemplate(11);

        stylesheet.clear();

        expect(stylesheet.getStyleId('discarded', 1)).toBe(0);
        expect(stylesheet.getStyleId('other-sheet', 2)).toBe(0);
        const clearedTemplate = stylesheet.getTemplate(11);
        expect(clearedTemplate.children?.map(({ name, properties }) => [name, properties?.rawMap?.count])).toEqual([
            ['numFmts', 0],
            ['fonts', 0],
            ['fills', 0],
            ['borders', 0],
            ['cellStyleXfs', 0],
            ['cellXfs', 0],
            ['cellStyles', 0],
            ['tableStyles', 0],
        ]);
        expect(other.getStyleId('discarded', 1)).toBe(1);
        expect(other.getTemplate(11)).toEqual(otherTemplate);

        stylesheet.clear();
        expect(stylesheet.getTemplate(11)).toEqual(clearedTemplate);
    });

    test('registering sheet one replaces only its name map without resetting existing records or other sheets', () => {
        const stylesheet = new Stylesheet();
        stylesheet.registerStyles([{ id: 'original', font: { bold: true } }], 1);
        stylesheet.registerStyles([{ id: 'other-sheet', font: { italic: true } }], 2);

        stylesheet.registerStyles([{ id: 'replacement', font: { underline: 'Single' } }], 1);

        expect(stylesheet.getStyleId('original', 1)).toBe(0);
        expect(stylesheet.getStyleId('replacement', 1)).toBe(3);
        expect(stylesheet.getStyleId('other-sheet', 2)).toBe(2);
        expect(stylesheet.getTemplate(11).children!.find((child) => child.name === 'cellXfs')!.children).toHaveLength(
            4
        );
    });
});
