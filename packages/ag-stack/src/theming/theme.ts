import type { Part } from './part';

/** A chart theme name, e.g. `'ag-default'`, or an AG Charts theme object. */
export type ThemeChartTheme = (string & {}) | object;

export type Theme<TParams = unknown> = {
    /**
     * Return a new theme that uses an theme part. The part will replace any
     * existing part of the same feature
     *
     * @param part a part, or a no-arg function that returns a part
     */
    withPart<TPartParams>(part: Part<TPartParams> | (() => Part<TPartParams>)): Theme<TParams & TPartParams>;

    /**
     * Return a new theme removes any existing part with a feature.
     *
     * @param feature the name of the part to remove, e.g. 'checkboxStyle'
     */
    withoutPart(feature: string): Theme<TParams>;

    /**
     * Return a new theme with different default values for the specified
     * params.
     *
     * @param defaults an object containing params e.g. {spacing: 10}
     */
    withParams(defaults: Partial<TParams>, mode?: string): Theme<TParams>;

    /**
     * Return a new theme that sets the default theme of Integrated Charts. A chart
     * theme set through the `chartThemes` grid option takes precedence.
     *
     * @param chartTheme a chart theme name, e.g. 'ag-accessible', or an AG Charts theme object
     * @param mode the theme mode the chart theme applies to, e.g. 'dark'. If omitted, it applies to every mode
     */
    withChartTheme(chartTheme: ThemeChartTheme, mode?: string): Theme<TParams>;
};
