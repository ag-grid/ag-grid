import { _setStyleInjectionEnabledForTesting } from 'ag-stack';
import { TestGridsManager } from 'ag-test-utils';
import type { MockInstance } from 'vitest';

import type { Theme } from 'ag-grid-community';
import { ValidationModule, createPart, enableDevValidations, themeQuartz } from 'ag-grid-community';

const RESERVED_MODES = ['__proto__', 'constructor', 'prototype'];

const ownKeys = (target: object) => Reflect.ownKeys(target).map(String);

const paramsCss = (): string =>
    Array.from(document.head.querySelectorAll<HTMLStyleElement>('style[data-ag-css^="ag-theme-params"]'))
        .map((el) => el.textContent ?? '')
        .join('\n');

describe('theme mode names reserved by Object', () => {
    const gridsManager = new TestGridsManager({ modules: [ValidationModule] });

    let consoleWarnSpy: MockInstance<typeof console.warn>;
    let objectPrototypeKeys: string[];
    let objectKeys: string[];

    const warnedReservedModes = () =>
        consoleWarnSpy.mock.calls.map((args) => args.join(' ')).filter((msg) => msg.includes('warning #362'));

    const createGrid = (theme: Theme) =>
        gridsManager.createGridAndWait('myGrid', { theme, columnDefs: [{ field: 'a' }], rowData: [{ a: 1 }] });

    beforeEach(() => {
        // Warning #362 is triggered on purpose here, so validations must not throw.
        enableDevValidations({ throwOn: [] });
        // IS_SSR is true under happy-dom, so grids don't inject theme CSS unless this is forced on.
        _setStyleInjectionEnabledForTesting(true);
        consoleWarnSpy = vitest.spyOn(console, 'warn').mockImplementation(() => {});
        objectPrototypeKeys = ownKeys(Object.prototype);
        objectKeys = ownKeys(Object);
    });

    afterEach(() => {
        gridsManager.reset();
        consoleWarnSpy.mockRestore();
        _setStyleInjectionEnabledForTesting(false);
        expect(ownKeys(Object.prototype)).toEqual(objectPrototypeKeys);
        expect(ownKeys(Object)).toEqual(objectKeys);
    });

    test.each(RESERVED_MODES)('withParams for mode %s is ignored with a warning', async (mode) => {
        await createGrid(
            themeQuartz.withParams({ accentColor: 'red' }, mode).withParams({ accentColor: 'blue' }, 'dark')
        );

        expect(warnedReservedModes()).toEqual([expect.stringContaining(`\`${mode}\``)]);
        expect(paramsCss()).not.toContain(`data-ag-theme-mode="${mode}"`);
        expect(paramsCss()).toContain('data-ag-theme-mode="dark"');
    });

    test.each(RESERVED_MODES)('part modeParams for mode %s are ignored with a warning', async (mode) => {
        const part = createPart({ feature: 'reservedMode', modeParams: { [mode]: { accentColor: 'red' } } });

        await createGrid(themeQuartz.withPart(part));

        expect(warnedReservedModes()).toEqual([expect.stringContaining(`\`${mode}\``)]);
        expect(paramsCss()).not.toContain(`data-ag-theme-mode="${mode}"`);
    });

    test('other mode names are not warned about', async () => {
        await createGrid(themeQuartz.withParams({ accentColor: 'red' }, 'proto'));

        expect(warnedReservedModes()).toEqual([]);
        expect(paramsCss()).toContain('data-ag-theme-mode="proto"');
    });
});
