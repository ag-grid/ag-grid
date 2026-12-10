import { defineComponent } from 'vue';
import type { PropType } from 'vue';

import type { ICellRendererParams } from 'ag-grid-community';

export default defineComponent({
    props: {
        params: {
            type: Object as PropType<ICellRendererParams & { isFilterRenderer?: boolean }>,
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
        if (!this.params.value) {
            this.text = this.params.isFilterRenderer ? '(Blanks)' : this.params.value;
        } else if (this.params.value === '(Select All)') {
            this.text = this.params.value;
        } else {
            this.flagUrl = `https://flags.fmcdn.net/data/flags/mini/${this.params.context.COUNTRY_CODES[this.params.value]}.png`;
            this.text = this.params.value;
        }
    },
});
