import { SPREADSHEET_NAMESPACE } from '../assets/excelConstants';
import { buildSharedString } from '../assets/excelUtils';
import type { XmlFactoryElement } from '../assets/xmlFactory';

export class SharedStringTable {
    private readonly strings = new Map<string, number>();
    private count = 0;

    public register(value: string): number {
        this.count++;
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

    public getUniqueCount(): number {
        return this.strings.size;
    }

    /** Creates an empty table whose remapper registers referenced strings in first-use order. */
    public createSubset(): { table: SharedStringTable; remap: (id: number) => number } {
        const values = Array.from(this.strings.keys());
        const table = new SharedStringTable();
        return { table, remap: (id) => table.register(values[id]) };
    }

    public getTemplate(): XmlFactoryElement {
        const { strings, count } = this;
        return {
            name: 'sst',
            properties: {
                rawMap: {
                    xmlns: SPREADSHEET_NAMESPACE,
                    count,
                    uniqueCount: strings.size,
                },
            },
            children: buildSharedString(strings),
        };
    }
}
