import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { ICON_NAME_TO_VALUE } from '../../../../packages/ag-grid-community/src/utils/iconNameToValue';
import { DEPRECATED_ICONS_V33 } from '../../../../packages/ag-grid-community/src/validation/rules/iconValidations';

const PAGE = join(import.meta.dirname, '../content/docs/custom-icons/index.mdoc');
const DEPRECATED_SENTINEL = '// Deprecated since v33';
const ENTRY = /^(\w+): '([\w-]+)'$/;

interface DocsIconList {
    icons: Map<string, string>;
    deprecated: string[];
}

function parseIconNamesBlock(content: string): DocsIconList {
    const section = content.split(/^## Icon Names$/m)[1];
    const block = /^```js\n([\s\S]*?)^```$/m.exec(section ?? '')?.[1];
    if (!block) {
        throw new Error('No ```js block found under "## Icon Names"');
    }

    const icons = new Map<string, string>();
    const deprecated: string[] = [];
    let inDeprecated = false;
    for (const rawLine of block.split('\n')) {
        const line = rawLine.trim();
        if (line === DEPRECATED_SENTINEL) {
            inDeprecated = true;
            continue;
        }
        if (line === '' || line.startsWith('//')) {
            continue;
        }
        const match = ENTRY.exec(line);
        if (!match) {
            throw new Error(`Unexpected line in the Icon Names list: "${rawLine}"`);
        }
        const [, name, cssName] = match;
        if (icons.has(name)) {
            throw new Error(`Icon name listed twice: ${name}`);
        }
        icons.set(name, cssName);
        if (inDeprecated) {
            deprecated.push(name);
        }
    }
    return { icons, deprecated };
}

describe('Custom Icons docs "Icon Names" list matches the grid icon mappings', () => {
    const { icons, deprecated } = parseIconNamesBlock(readFileSync(PAGE, 'utf8'));
    const gridIcons: Record<string, string> = ICON_NAME_TO_VALUE;

    it('lists only grid icon names', () => {
        expect([...icons.keys()].filter((name) => !(name in gridIcons))).toEqual([]);
    });

    it('lists every grid icon name', () => {
        expect(Object.keys(gridIcons).filter((name) => !icons.has(name))).toEqual([]);
    });

    it('gives each icon the CSS name the grid renders by default', () => {
        const mismatches = [...icons]
            .filter(([name, cssName]) => name in gridIcons && gridIcons[name] !== cssName)
            .map(([name, cssName]) => `${name}: docs '${cssName}', grid '${gridIcons[name]}'`);
        expect(mismatches).toEqual([]);
    });

    it(`lists exactly the deprecated icon names under "${DEPRECATED_SENTINEL}"`, () => {
        expect(deprecated.sort()).toEqual([...DEPRECATED_ICONS_V33].sort());
    });
});
