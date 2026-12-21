type XmlAttributeMap = Record<string, string | number | boolean | null | undefined>;

export interface XmlFactoryElement {
    name: string;
    properties?: {
        prefixedAttributes?: { prefix: string; map: XmlAttributeMap }[];
        rawMap?: XmlAttributeMap;
    };
    textNode?: string | null;
    children?: Iterable<XmlFactoryElement>;
}

/** Templates that assemble their children in memory, rather than yielding them to the writer. */
export interface XmlTreeElement extends XmlFactoryElement {
    children?: XmlTreeElement[];
}

const XML_DECLARATION = '<?xml version="1.0" encoding="UTF-8" standalone="yes" ?>';
const LINE_SEPARATOR = '\r\n';
const XML_CHUNK_SIZE = 65536;

/** Serialises an XML fragment. Callers must escape text and attribute values before passing them in. */
export function createXml(xmlElement: XmlFactoryElement): string {
    const writer = new XmlWriter();
    writer.writeElement(xmlElement);
    return writer.toString();
}

/** Serialises an XML part with a UTF-8 declaration. The caller supplies pre-escaped values. */
export function createXmlPart(element: XmlFactoryElement): string {
    return XML_DECLARATION + createXml(element);
}

class XmlWriter {
    private readonly chunks: string[] = [];
    private readonly currentChunk: string[] = [];
    private currentChunkSize = 0;

    public writeElement(element: XmlFactoryElement): void {
        const { name, children, textNode } = element;
        const opening = '<' + name + getAttributes(element);
        if (!children && textNode == null) {
            this.write(opening + '/>' + LINE_SEPARATOR);
        } else if (textNode != null) {
            this.write(opening + '>' + textNode + '</' + name + '>' + LINE_SEPARATOR);
        } else {
            this.write(opening + '>' + LINE_SEPARATOR);
            if (children) {
                for (const child of children) {
                    this.writeElement(child);
                }
            }
            this.write('</' + name + '>' + LINE_SEPARATOR);
        }
    }

    public toString(): string {
        this.flush();
        return this.chunks.join('');
    }

    private write(value: string): void {
        this.currentChunk.push(value);
        this.currentChunkSize += value.length;
        if (this.currentChunkSize >= XML_CHUNK_SIZE) {
            this.flush();
        }
    }

    private flush(): void {
        this.chunks.push(this.currentChunk.join(''));
        this.currentChunk.length = 0;
        this.currentChunkSize = 0;
    }
}

function getAttributes({ properties }: XmlFactoryElement): string {
    let props: string = '';
    if (properties?.prefixedAttributes) {
        for (const { prefix, map } of properties.prefixedAttributes) {
            for (const key of Object.keys(map)) {
                props += attribute(prefix + key, map[key]);
            }
        }
    }
    if (properties?.rawMap) {
        for (const key of Object.keys(properties.rawMap)) {
            props += attribute(key, properties.rawMap[key]);
        }
    }
    return props;
}

function attribute(key: string, value: unknown): string {
    if (!value && value !== '' && value !== 0) {
        return '';
    }

    return ` ${key}="${value}"`;
}
