import { defineComponent } from 'vue';
import type { PropType } from 'vue';

import type { ICellRendererParams } from 'ag-grid-community';

import { COUNTRY_CODES } from './countryCodes';

export default defineComponent({
    props: {
        params: {
            type: Object as PropType<ICellRendererParams>,
            required: true,
        },
    },
    template: `<div><img v-if="flagUrl" class="flag" border="0" width="15" height="10" :src="flagUrl" /> {{ params.value }}</div>`,
    data() {
        return {
            flagUrl: '',
        };
    },
    beforeMount() {
        const code = this.params.value ? COUNTRY_CODES[this.params.value] : undefined;
        this.flagUrl = code ? `https://flags.fmcdn.net/data/flags/mini/${code}.png` : '';
    },
});
