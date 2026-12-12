import { buildSharedString } from '../../assets/excelUtils';
import type { XmlFactoryElement } from '../../assets/xmlFactory';
import { WorkbookError } from '../../workbookError';

export class SharedStringTable {
    private readonly strings = new Map<string, number>();
    private count = 0;

    public register(value: string): number {
        ++this.count;
        const strings = this.strings;
        let index = strings.get(value);
        if (index === undefined) {
            index = strings.size;
            strings.set(value, index);
        }
        return index;
    }

    public clear(): void {
        this.strings.clear();
        this.count = 0;
    }

    // Only subset exports need to remap the final XML, including caller edits.
    public createSubset(): { table: SharedStringTable; remap: (xml: string) => string } {
        const values = Array.from(this.strings.keys());
        const table = new SharedStringTable();
        // Match the shared-string cell form emitted by cell.ts, never numeric or formula values.
        const remap = (xml: string) =>
            xml.replace(
                /(<c\s[^>]*?\bt\s*=\s*["']s["'][^>]*>\s*<v>\s*)(\d+)(?=\s*<\/v>)/g,
                (_, prefix: string, id: string) => {
                    const value = values[Number(id)];
                    if (value === undefined) {
                        throw new WorkbookError('sheetData');
                    }
                    return prefix + table.register(value);
                }
            );
        return { table, remap };
    }

    public getTemplate(): XmlFactoryElement {
        const { strings, count } = this;
        return {
            name: 'sst',
            properties: {
                rawMap: {
                    xmlns: 'http://schemas.openxmlformats.org/spreadsheetml/2006/main',
                    count,
                    uniqueCount: strings.size,
                },
            },
            children: buildSharedString(strings),
        };
    }
}
