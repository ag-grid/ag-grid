import { CONFORMANCE_LEVELS } from '@ag-website-shared/components/conformance-level/conformanceLevels';
import { component } from '@astrojs/markdoc/config';
import type { Render } from '@astrojs/markdoc/config';
import type { Config, Schema } from '@markdoc/markdoc';

export const conformanceLevel: Schema<Config, Render> = {
    render: component('../../external/ag-website-shared/src/components/conformance-level/ConformanceLevel.astro'),
    attributes: {
        level: { type: String, required: true, matches: [...CONFORMANCE_LEVELS] },
    },
};
