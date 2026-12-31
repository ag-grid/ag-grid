import type { XmlTreeElement } from './xmlFactory';
import { createXml, createXmlPart } from './xmlFactory';

describe('Excel XML writer', () => {
    const children: XmlTreeElement[] = [
        { name: 'empty' },
        { name: 'text', textNode: 'A&amp;B' },
        { name: 'blank', textNode: '' },
        { name: 'children', children: [] },
    ];

    test('preserves attributes, text, empty elements and line endings', () => {
        expect(
            createXml({
                name: 'root',
                properties: {
                    prefixedAttributes: [{ prefix: 'xmlns:', map: { x: 'urn:test' } }],
                    rawMap: { zero: 0, blank: '', hidden: false, enabled: true, absent: undefined },
                },
                children,
            })
        ).toBe(
            '<root xmlns:x="urn:test" zero="0" blank="" enabled="true">\r\n' +
                '<empty/>\r\n<text>A&amp;B</text>\r\n<blank></blank>\r\n<children>\r\n</children>\r\n</root>\r\n'
        );
        expect(createXmlPart({ name: 'worksheet' })).toBe(
            '<?xml version="1.0" encoding="UTF-8" standalone="yes" ?><worksheet/>\r\n'
        );
    });

    test('serialises iterable children identically to arrays, including large text nodes', () => {
        const value = 'a'.repeat(100_000);
        function* elements(): Iterable<XmlTreeElement> {
            yield* children;
            yield { name: 'large', textNode: value };
        }

        expect(createXml({ name: 'root', children: elements() })).toBe(
            createXml({ name: 'root', children: [...children, { name: 'large', textNode: value }] })
        );
    });
});
