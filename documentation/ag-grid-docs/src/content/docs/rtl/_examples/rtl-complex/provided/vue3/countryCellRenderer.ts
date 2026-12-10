import { defineComponent } from 'vue';
import type { PropType } from 'vue';

import type { ICellRendererParams } from 'ag-grid-community';

export default defineComponent({
    props: {
        params: {
            type: Object as PropType<ICellRendererParams>,
            required: true,
        },
    },
    template: `<div><img v-if="flagUrl" class="flag" border="0" width="15" height="10" :src="flagUrl" /> {{ text }}</div>`,
    data() {
        return {
            flagUrl: '',
            text: '',
        };
    },
    beforeMount() {
        const value = this.params.value;

        // No country to show (blank cell, or the set filter's "select all" row): render the raw value with no flag.
        if (value == null || value === '' || value === '(Select All)') {
            this.text = value;
            return;
        }

        // Flags are keyed by the English country name (see COUNTRY_CODES on the grid context). In Arabic/Hebrew
        // mode the localised names have no entry, so `code` is undefined and we render the country text with no
        // image - this guards against `undefined.png` 404s.
        const code = this.params.context.COUNTRY_CODES[value];
        if (code) {
            this.flagUrl = `https://flags.fmcdn.net/data/flags/mini/${code}.png`;
        }
        this.text = value;
    },
});
