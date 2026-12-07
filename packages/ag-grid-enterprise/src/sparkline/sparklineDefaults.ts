import type { AgSparklineOptions } from 'ag-charts-types';

import { _mergeDeep } from 'ag-grid-community';

type SparklineType = NonNullable<AgSparklineOptions['type']>;

interface SparklineDefaults {
    series: Partial<AgSparklineOptions>;
    label: AgSparklineOptions['label'];
}

const UNFITTED_LABEL = { wrapping: 'never', truncate: false } as const;
const OVERLAP_CHART_LABELS = { axisLabels: true, crossLineLabels: true, regionLabels: true } as const;

const MARKER_SPARKLINE_DEFAULTS: SparklineDefaults = {
    series: { itemPadding: 0 },
    label: {
        ...UNFITTED_LABEL,
        placement: 'top',
        collision: { alwaysShow: true, collideWith: { ...OVERLAP_CHART_LABELS, seriesArea: true } },
    },
};

/** Defaults the grid keeps in place of AG Charts' own, beneath every sparkline option a user supplies. */
const SPARKLINE_DEFAULTS: Record<SparklineType, SparklineDefaults> = {
    bar: {
        series: { itemPadding: 0, highlight: { unhighlightedItem: { opacity: 0.6 } } },
        label: { ...UNFITTED_LABEL, collision: { alwaysShow: true, collideWith: OVERLAP_CHART_LABELS } },
    },
    line: MARKER_SPARKLINE_DEFAULTS,
    area: MARKER_SPARKLINE_DEFAULTS,
};

export function withSparklineDefaults(options: AgSparklineOptions | undefined): AgSparklineOptions {
    const defaults: SparklineDefaults | undefined = SPARKLINE_DEFAULTS[options?.type ?? 'line'];
    // AG Charts shows a label once any of its options is set, so only a label the user configured gets defaults.
    const seriesDefaults = options?.label == null ? defaults?.series : { ...defaults?.series, label: defaults?.label };
    const merged = {} as AgSparklineOptions;
    _mergeDeep(merged, seriesDefaults, true, true);
    _mergeDeep(merged, options, true, true);
    return merged;
}
