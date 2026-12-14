import { createXml } from '../../../assets/xmlFactory';
import fillFactory from './fill';

describe('Excel fill colours', () => {
    test('continues to omit empty legacy fill colours', () => {
        const xml = createXml(fillFactory.getTemplate({ patternType: 'solid', fgRgb: '', bgRgb: '' }));
        expect(xml).not.toContain('fgColor');
        expect(xml).not.toContain('bgColor');
    });

    test('retains zero-valued theme, tint and indexed attributes', () => {
        const xml = createXml(
            fillFactory.getTemplate({
                patternType: 'solid',
                fgTheme: '0',
                fgTint: '0',
                bgIndexed: '0',
            })
        );
        expect(xml).toContain('<fgColor theme="0" tint="0"/>');
        expect(xml).toContain('<bgColor indexed="0"/>');
    });

    test('writes only the colour representation Excel prioritises', () => {
        const xml = createXml(
            fillFactory.getTemplate({
                patternType: 'solid',
                fgTheme: '1',
                fgRgb: 'FF000000',
                bgIndexed: '0',
                bgRgb: 'FFFFFFFF',
            })
        );
        expect(xml).toContain('<fgColor theme="1"/>');
        expect(xml).toContain('<bgColor rgb="FFFFFFFF"/>');
    });
});
