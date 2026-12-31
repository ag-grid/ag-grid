import { component } from '@astrojs/markdoc/config';
import type { Render } from '@astrojs/markdoc/config';
import type { Config, Schema } from '@markdoc/markdoc';

export const reportTable: Schema<Config, Render> = {
    render: component('../../external/ag-website-shared/src/components/report-table/ReportTable.astro'),
    attributes: {
        label: { type: String, required: true },
    },
};

export const dash: Schema<Config, Render> = {
    render: component('../../external/ag-website-shared/src/components/report-table/Dash.astro'),
};
