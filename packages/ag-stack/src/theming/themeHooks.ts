import type { IEnvironment } from '../interfaces/iEnvironment';

export interface _ThemeUseContext {
    environment: IEnvironment;
    styleContainer: HTMLElement;
    cssLayer: string | undefined;
    nonce: string | undefined;
    loadThemeGoogleFonts: boolean | undefined;
}

/**
 * @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time.
 */
export type _ThemeType = 'theming-api' | 'static' | 'legacy';

/**
 * What the grid uses of a theme, shared by Theming API, static CSS and legacy themes.
 * @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time.
 */
export interface _ThemeHooks {
    readonly _type: _ThemeType;
    _getCssClasses(): [inheritClass: string, applyClass: string];
    /** Injects the CSS that belongs to the theme itself, e.g. its parts and params. */
    _startUse?(ctx: _ThemeUseContext): void;
    /** Called when the grid stops using the theme, because the theme changed or the grid was destroyed. */
    _stopUse?(): void;
}
