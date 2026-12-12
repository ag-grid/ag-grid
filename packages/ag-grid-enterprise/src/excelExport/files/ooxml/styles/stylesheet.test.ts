import type { ExcelBorder, ExcelStyle } from 'ag-grid-community';

import { createXml } from '../../../assets/xmlFactory';
import type { WorksheetStyle } from '../../../workbookTypes';
import { Stylesheet } from './stylesheet';

describe('Stylesheet', () => {
    test('initialises OOXML defaults and applies font-size fallback without changing registered fonts', () => {
        const stylesheet = new Stylesheet();

        expect(stylesheet.registerStyles([]).size).toBe(0);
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

        stylesheet.registerStyles([
            { id: 'theme', font: { fontName: 'Calibri', family: 'Swiss' } },
            { id: 'implicit', font: { fontName: 'Arial' } },
            { id: 'explicit', font: { fontName: 'Arial', size: 22 } },
        ]);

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

    test('maps public fill, alignment and border values to XLSX styles', () => {
        const stylesheet = new Stylesheet();
        stylesheet.registerStyles([
            {
                id: 'report',
                interior: { pattern: 'ThinDiagCross', color: '#112233' },
                alignment: { horizontal: 'CenterAcrossSelection', vertical: 'JustifyDistributed' },
                borders: {
                    borderLeft: { lineStyle: 'Dot', weight: 2 },
                    borderRight: { lineStyle: 'Dash', weight: 2, color: '#112233' },
                    borderTop: { lineStyle: 'DashDotDot', weight: 2 },
                    borderBottom: { lineStyle: 'Continuous', weight: 0 },
                },
            },
        ]);

        const xml = createXml(stylesheet.getTemplate(11));
        expect(xml).toContain('<patternFill patternType="lightTrellis">');
        expect(xml).toContain('<alignment horizontal="centerContinuous" vertical="justify"/>');
        expect(xml).toContain('<left style="dotted">');
        expect(xml).toMatch(/<right style="mediumDashed">\s*<color rgb="FF112233"\/>/);
        expect(xml).toContain('<top style="mediumDashDotDot">');
        expect(xml).toContain('<bottom style="hair">');
    });

    test('preserves native OOXML fill patterns supplied by JavaScript callers', () => {
        const stylesheet = new Stylesheet();
        stylesheet.registerStyles([
            // @ts-expect-error JavaScript callers can pass the OOXML name instead of HorzStripe.
            { id: 'native', interior: { pattern: 'darkHorizontal' } },
        ]);

        expect(createXml(stylesheet.getTemplate(11))).toContain('<patternFill patternType="darkHorizontal"/>');
    });

    test('falls back to General for unknown horizontal alignments from JavaScript callers', () => {
        const stylesheet = new Stylesheet();
        stylesheet.registerStyles([
            // @ts-expect-error Exercise an alignment outside the public type.
            { id: 'unknown', alignment: { horizontal: 'Unknown' } },
        ]);

        expect(createXml(stylesheet.getTemplate(11))).toContain('<alignment horizontal="general"/>');
    });

    test.each<[ExcelBorder['lineStyle'], ExcelBorder['weight'], string]>([
        [undefined, undefined, 'thin'],
        ['None', undefined, 'none'],
        ['Double', undefined, 'double'],
        ['SlantDashDot', undefined, 'slantDashDot'],
        ['Dot', 2, 'dotted'],
        ['Continuous', undefined, 'hair'],
        ['Continuous', 0, 'hair'],
        ['Continuous', 1, 'thin'],
        ['Continuous', 2, 'medium'],
        ['Continuous', 3, 'thick'],
        ['Dash', 1, 'dashed'],
        ['Dash', 2, 'mediumDashed'],
        ['Dash', 3, 'dashed'],
        ['DashDot', 1, 'dashDot'],
        ['DashDot', 2, 'mediumDashDot'],
        ['DashDot', 3, 'dashDot'],
        ['DashDotDot', 1, 'dashDotDot'],
        ['DashDotDot', 2, 'mediumDashDotDot'],
        ['DashDotDot', 3, 'dashDotDot'],
    ])('maps border style %s with weight %s to %s', (lineStyle, weight, expected) => {
        const stylesheet = new Stylesheet();
        stylesheet.registerStyles([{ id: 'border', borders: { borderLeft: { lineStyle, weight } } }]);

        expect(createXml(stylesheet.getTemplate(11))).toContain(`<left style="${expected}">`);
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
        const firstIds = first.registerStyles([firstStyle, { ...firstStyle, id: 'first-only' }]);
        const firstTemplate = first.getTemplate(11);

        const second = new Stylesheet();
        const secondStyle: ExcelStyle = {
            id: 'shared',
            font: { fontName: 'Courier New', color: '#445566' },
            interior: { pattern: 'Solid', color: '#445566' },
            borders: { borderTop: { lineStyle: 'Double', color: '#445566' } },
            numberFormat: { format: '0.00000' },
        };
        const secondIds = second.registerStyles([secondStyle, { ...secondStyle, id: 'second-only' }]);
        const secondTemplate = second.getTemplate(16);

        expect(first.getTemplate(11)).toEqual(firstTemplate);
        expect(firstIds.get('shared')).toBe(1);
        expect(firstIds.get('first-only')).toBe(1);
        expect(firstIds.has('second-only')).toBe(false);
        expect(secondIds.get('shared')).toBe(1);
        expect(secondIds.get('second-only')).toBe(1);
        expect(secondIds.has('first-only')).toBe(false);

        const laterIds = first.registerStyles([{ id: 'later', font: { italic: true } }]);

        expect(laterIds.get('later')).toBe(2);
        expect(secondIds.has('later')).toBe(false);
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
        const firstIds = stylesheet.registerStyles([
            style,
            { ...style, id: 'alias' },
            { id: 'shared', font: { bold: true } },
            { id: '', font: { bold: true } },
        ]);
        const secondIds = stylesheet.registerStyles([
            { id: 'shared', font: { italic: true } },
            { ...style, id: 'alias', font: { fontName: 'Arial', color: 'FF112233' } },
        ]);

        expect(firstIds.get('shared')).toBe(1);
        expect(secondIds.get('shared')).toBe(2);
        expect(firstIds.get('alias')).toBe(1);
        expect(secondIds.get('alias')).toBe(1);
        expect(firstIds.has('')).toBe(false);
        expect(firstIds.has('missing')).toBe(false);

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
        stylesheet.registerStyles([style]);
        stylesheet.registerStyles([{ ...style, id: 'other-sheet' }]);

        const other = new Stylesheet();
        const otherIds = other.registerStyles([style]);
        const otherTemplate = other.getTemplate(11);

        stylesheet.clear();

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
        expect(otherIds.get('discarded')).toBe(1);
        expect(other.getTemplate(11)).toEqual(otherTemplate);

        stylesheet.clear();
        expect(stylesheet.getTemplate(11)).toEqual(clearedTemplate);
    });

    test('returns independent name maps without resetting the workbook records', () => {
        const stylesheet = new Stylesheet();
        const first = stylesheet.registerStyles([{ id: 'original', font: { bold: true } }]);
        const second = stylesheet.registerStyles([{ id: 'other-sheet', font: { italic: true } }]);
        const third = stylesheet.registerStyles([{ id: 'replacement', font: { underline: 'Single' } }]);

        expect(first.get('original')).toBe(1);
        expect(third.has('original')).toBe(false);
        expect(third.get('replacement')).toBe(3);
        expect(second.get('other-sheet')).toBe(2);
        expect(stylesheet.getTemplate(11).children!.find((child) => child.name === 'cellXfs')!.children).toHaveLength(
            4
        );
    });
});
