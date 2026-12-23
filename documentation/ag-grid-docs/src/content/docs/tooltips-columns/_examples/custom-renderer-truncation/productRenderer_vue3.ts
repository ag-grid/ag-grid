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
    template: `
    <div class="product">
      <span class="product-code">{{ params.data.code }}</span>
      <span class="product-name" ref="eName">{{ params.value }}</span>
    </div>
    `,
    mounted() {
        this.params.setTooltipTruncationCheck(() => {
            const element = this.$refs.eName as HTMLSpanElement;
            return element.scrollWidth > element.clientWidth;
        });
    },
});
