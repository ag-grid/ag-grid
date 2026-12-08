import type { ExcelThemeFont } from '../../../assets/excelInterfaces';
import { convertLegacyFont, defaultFont, getFontKey } from './fontUtils';

describe('Excel font identity', () => {
    test('keeps fixed and theme fonts distinct even when they look the same', () => {
        const fixed = convertLegacyFont({ fontName: 'Calibri', family: 'Swiss', color: '#000000' });
        expect(getFontKey(fixed)).not.toBe(getFontKey(defaultFont));
        expect(getFontKey({ ...defaultFont, color: { theme: '0' } })).not.toBe(getFontKey(defaultFont));
        expect(getFontKey({ ...defaultFont, scheme: 'major' })).not.toBe(getFontKey(defaultFont));
    });

    test.each<[keyof ExcelThemeFont, unknown]>([
        ['fontName', 'Arial'],
        ['size', 16],
        ['family', '1'],
        ['bold', true],
        ['italic', true],
        ['outline', true],
        ['shadow', true],
        ['strikeThrough', true],
        ['underline', 'double'],
        ['verticalAlign', 'superscript'],
    ])('includes %s in the font identity', (property, value) => {
        const font = convertLegacyFont({});
        expect(getFontKey({ ...font, [property]: value })).not.toBe(getFontKey(font));
    });

    test('normalises equivalent legacy colour and font definitions without mutating them', () => {
        const font = { fontName: 'Arial', color: '#123456', family: 'Swiss', underline: 'Single' as const };
        const original = { ...font };
        const converted = convertLegacyFont(font);
        expect(converted).toMatchObject({
            fontName: 'Arial',
            color: { rgb: 'FF123456' },
            family: '2',
            underline: 'single',
        });
        expect(getFontKey(converted)).toBe(getFontKey(convertLegacyFont({ ...font, color: 'FF123456' })));
        expect(font).toEqual(original);
    });
});
