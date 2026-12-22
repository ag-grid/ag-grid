import { describe, expect, it, vi } from 'vitest';

import { createPart } from './partImpl';
import type { SharedThemeParams } from './shared/shared-css';
import type { Theme } from './theme';
import { _asThemeImpl, createSharedTheme } from './themeImpl';
import type { ThemeLogger } from './themeLogger';
import type { AdditionalParamTypes } from './themeTypeUtils';

type TestParams = SharedThemeParams & Record<string, unknown>;

const makeLogger = () => ({ error: vi.fn(), warn: vi.fn(), preInitErr: vi.fn() });

const patternToCss = (value: unknown) => (value === 'invalid' ? false : `pattern(${value})`);

const createTestTheme = (paramTypes?: AdditionalParamTypes, themeLogger: ThemeLogger = makeLogger()) =>
    createSharedTheme<TestParams>({ themeLogger, paramTypes });

const paramsCss = (theme: Theme<TestParams>) => _asThemeImpl(theme)._getParamsCss();

describe('createSharedTheme', () => {
    it('applies overridePrefix from the options object', () => {
        const theme = createSharedTheme<TestParams>({ themeLogger: makeLogger(), overridePrefix: 'grid' });
        expect(paramsCss(theme)).toContain('--ag-inherited-accent-color: var(--ag-grid-accent-color);');
    });
});

describe('additional param types', () => {
    it('convert a param with a matching suffix in the default mode', () => {
        const theme = createTestTheme({ pattern: patternToCss }).withParams({ chartFillPattern: 'dots' });
        expect(paramsCss(theme)).toContain(
            '--ag-chart-fill-pattern: var(--ag-inherited-chart-fill-pattern, pattern(dots));'
        );
    });

    it('convert a param with a matching suffix in a named mode', () => {
        const theme = createTestTheme({ pattern: patternToCss }).withParams({ chartFillPattern: 'stripes' }, 'dark');
        const darkCss = paramsCss(theme).split('[data-ag-theme-mode="dark"]) & {')[1];
        expect(darkCss).toContain('--ag-chart-fill-pattern: var(--ag-inherited-chart-fill-pattern, pattern(stripes));');
    });

    it('match suffixes ignoring case', () => {
        const theme = createTestTheme({ Pattern: patternToCss }).withParams({ fillpattern: 'dots' });
        expect(paramsCss(theme)).toContain('--ag-fillpattern: var(--ag-inherited-fillpattern, pattern(dots));');
    });

    it('take precedence over built-in types, leaving other params on the built-in types', () => {
        const theme = createTestTheme({ specialColor: patternToCss }).withParams({
            chartSpecialColor: 'red',
            accentColor: 'blue',
        });
        const css = paramsCss(theme);
        expect(css).toContain('--ag-chart-special-color: var(--ag-inherited-chart-special-color, pattern(red));');
        expect(css).toContain('--ag-accent-color: var(--ag-inherited-accent-color, blue);');
    });

    it('use the first matching suffix in key order', () => {
        const theme = createTestTheme({
            fillPattern: (value) => `first(${value})`,
            pattern: (value) => `second(${value})`,
        }).withParams({ chartFillPattern: 'dots' });
        expect(paramsCss(theme)).toContain(
            '--ag-chart-fill-pattern: var(--ag-inherited-chart-fill-pattern, first(dots));'
        );
    });

    it('are kept on themes returned by withPart, withoutPart and withParams', () => {
        const theme = createTestTheme({ pattern: patternToCss })
            .withPart(createPart({ feature: 'x' }))
            .withoutPart('x')
            .withParams({ chartFillPattern: 'dots' });
        expect(paramsCss(theme)).toContain(
            '--ag-chart-fill-pattern: var(--ag-inherited-chart-fill-pattern, pattern(dots));'
        );
    });

    it('log the invalid theme param error for a rejected value and omit the variable', () => {
        const themeLogger = makeLogger();
        const theme = createTestTheme({ pattern: patternToCss }, themeLogger).withParams({
            chartFillPattern: 'invalid',
        });
        const css = paramsCss(theme);
        expect(themeLogger.error).toHaveBeenCalledWith(107, { key: 'chartFillPattern', value: 'invalid' });
        expect(css).not.toContain('--ag-chart-fill-pattern:');
    });

    // Each order uses its own param name because built-in type lookup is memoized by name across the file
    it.each([
        ['plain theme first', 'plainFirstPattern', true],
        ['extended theme first', 'extendedFirstPattern', false],
    ])('have no effect on other themes (%s)', (_order, param, plainFirst) => {
        const plain = createTestTheme().withParams({ [param]: 4 });
        const extended = createTestTheme({ pattern: patternToCss }).withParams({ [param]: 4 });
        const extendedCssFirst = plainFirst ? undefined : paramsCss(extended);
        const plainCss = paramsCss(plain);
        const extendedCss = extendedCssFirst ?? paramsCss(extended);
        const variable = param.replace(/[A-Z]/g, (c) => '-' + c.toLowerCase());
        expect(plainCss).toContain(`--ag-${variable}: var(--ag-inherited-${variable}, 4px);`);
        expect(extendedCss).toContain(`--ag-${variable}: var(--ag-inherited-${variable}, pattern(4));`);
    });
});
