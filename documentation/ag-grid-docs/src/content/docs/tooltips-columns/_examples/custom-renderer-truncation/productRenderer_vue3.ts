import type { PropType } from 'vue';
import { defineComponent } from 'vue';

import type { ICellRendererParams } from 'ag-grid-community';

import type { StockItem } from './interfaces';

export default defineComponent({
    props: {
        params: {
            type: Object as PropType<ICellRendererParams<StockItem, string>>,
            required: true,
        },
    },
    template: `
        <div class="product">
            <span class="product-code">{{ params.data?.code }}</span>
            <span class="product-name" ref="label">{{ params.value }}</span>
        </div>
    `,
    mounted() {
        this.params.setTooltipTruncationCheck(() => {
            const label = this.$refs.label as HTMLSpanElement;
            return label.scrollWidth > label.clientWidth;
        });
    },
});
