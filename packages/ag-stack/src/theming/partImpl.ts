import { _injectGlobalCSS } from './inject';
import type { Part } from './part';
import type { ThemeChartTheme } from './theme';
import type { Feature, WithParamTypes } from './themeTypes';

// string & {} used to preserve auto-complete from string union but allow any string
type AnyString = string & {};
// This utility type is a no-op (Expand<T> === T) but it changes the display of
// the type in the IDE so that it shows something like Part<{myColor: ColorValue}>
// instead of something like Part<WithParamTypes<InputStyleParams>>
type ExpandTypeKeys<T> = T extends infer O
    ? {
          [K in keyof O]: O[K];
      }
    : never;
type CreatePartArgs<T> = {
    /**
     * A string feature, e.g. 'iconSet'. Adding a part to a theme will remove
     * any existing part with the same feature.
     */
    feature?: Feature | AnyString;

    /**
     * Default parameters for the part.
     */
    params?: WithParamTypes<T>;

    /**
     * Parameters for different theme modes, e.g. 'dark' or 'light'. Setting
     * `modeParams: {myMode: {myColor: 'red'}}` on a theme part is the equivalent
     * of `theme.withParams({myColor: 'red'}, 'myMode')`.
     */
    modeParams?: Record<string, WithParamTypes<T>>;

    /**
     * CSS styles associated with this part. The CSS will be injected into the
     * page when the theme is used by a grid.
     *
     * The grid uses CSS nested to wrap this CSS in a selector that ensures it
     * only applies to grids that are using a theme containing this part.
     */
    css?: string | (() => string);

    /**
     * URLs of CSS files to import before the part's CSS.
     */
    cssImports?: string[];
};
/**
 * Create a new empty part.
 *
 * @param feature an The part feature, e.g. 'iconSet'. Adding a part to a theme will remove any existing part with the same feature.
 * @param variant an optional identifier for debugging, if omitted one will be generated
 */

export const createPart = <T = unknown>(args: CreatePartArgs<T>): Part<ExpandTypeKeys<WithParamTypes<T>>> => {
    // The annotation has to sit on the `new`, not on its own line, or it marks nothing and an unused
    // part is never dropped.
    return /*#__PURE__*/ new PartImpl(args) as any;
};

export const defaultModeName = '$default';
let partCounter = 0;
/** @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export class PartImpl implements Part {
    feature?: string;
    modeParams: Record<string, Record<string, unknown>>;
    css?: string | (() => string);
    cssImports?: string[];
    chartThemes?: Record<string, ThemeChartTheme>;
    /** True for parts added by `withChartTheme`, whose chart theme beats those of other parts. */
    explicitChartTheme?: boolean;

    _inject?: { css: string; class: string } | false;

    constructor({ feature, params, modeParams = {}, css, cssImports }: CreatePartArgs<unknown>) {
        this.feature = feature;
        this.css = css;
        this.cssImports = cssImports;
        this.modeParams = {
            // NOTE: it's important that default is defined first, putting it
            // first in iteration order, because when merging params the default
            // params override any prior modal params, so modal params in this
            // part need to come after default params to prevent them from being
            // immediately overridden.
            [defaultModeName]: {
                ...modeParams[defaultModeName],
                ...params,
            },
            ...modeParams,
        };
    }

    use(styleContainer: HTMLElement | undefined, layer: string | undefined, nonce: string | undefined): string | false {
        let inject = this._inject;
        if (inject == null) {
            let { css } = this;
            if (css) {
                const className = `ag-theme-${this.feature ?? 'part'}-${++partCounter}`;
                if (typeof css === 'function') {
                    css = css();
                }
                css = `:where(.${className}) {\n${css}\n}\n`;
                for (const cssImport of this.cssImports ?? []) {
                    css = `@import url(${JSON.stringify(cssImport)});\n${css}`;
                }
                inject = { css, class: className };
            } else {
                inject = false;
            }
            this._inject = inject;
        }
        if (inject && styleContainer) {
            _injectGlobalCSS(inject.css, styleContainer, inject.class, layer, 1, nonce);
        }
        return inject ? inject.class : false;
    }
}

/**
 * Set the chart themes a part carries, keyed by theme mode.
 * @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time.
 */
export const _withPartChartThemes = <T>(part: Part<T>, chartThemes: Record<string, ThemeChartTheme>): Part<T> => {
    if (part instanceof PartImpl) {
        part.chartThemes = chartThemes;
    }
    return part;
};
