import { defineComponent, nextTick } from 'vue';
import type { PropType } from 'vue';

import type { ICellEditorParams } from 'ag-grid-community';

export default defineComponent({
    props: {
        params: {
            type: Object as PropType<ICellEditorParams>,
            required: true,
        },
    },
    // a radio group, so screen readers announce the faces as a choice of mood
    template: `
      <div class="mood" role="radiogroup" aria-label="Mood" @keydown="onKeyDown">
      <!-- only the chosen face is in the tab order, the arrow keys move between the faces -->
      <img ref="happyImg" src="https://www.ag-grid.com/example-assets/smileys/happy.png" alt="Happy" role="radio" :aria-checked="happy" :tabindex="happy ? 0 : -1" @click="onClick(true)" :class="{ selected: happy, default: !happy }">
      <img ref="sadImg" src="https://www.ag-grid.com/example-assets/smileys/sad.png" alt="Sad" role="radio" :aria-checked="!happy" :tabindex="happy ? -1 : 0" @click="onClick(false)" :class="{ selected: !happy, default: happy }">
      </div>
    `,
    data() {
        return {
            happy: false,
            imgForMood: null,
        };
    },
    methods: {
        getValue(): string {
            return this.happy ? 'Happy' : 'Sad';
        },

        isPopup() {
            return true;
        },

        setHappy(happy: boolean) {
            this.happy = happy;
        },

        toggleMood() {
            this.setHappy(!this.happy);
            this.focusSelected();
        },

        focusSelected() {
            (this.$refs[this.happy ? 'happyImg' : 'sadImg'] as HTMLElement).focus();
        },

        onClick(happy: boolean) {
            this.setHappy(happy);
            this.params.stopEditing();
        },

        onKeyDown(event: KeyboardEvent) {
            const key = event.key;
            if (
                key == 'ArrowLeft' || // left
                key == 'ArrowRight'
            ) {
                // right
                this.toggleMood();
                event.stopPropagation();
            }
        },
    },
    created() {
        this.setHappy(this.params.value === 'Happy');
    },
    mounted() {
        nextTick(() => {
            this.focusSelected();
        });
    },
});
