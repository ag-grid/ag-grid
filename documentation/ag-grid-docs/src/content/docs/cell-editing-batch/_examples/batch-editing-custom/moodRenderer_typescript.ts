import type { ICellRendererComp, ICellRendererParams } from 'ag-grid-community';

export class MoodRenderer implements ICellRendererComp {
    eGui!: HTMLSpanElement;
    mood?: string;

    init(params: ICellRendererParams) {
        const div = (this.eGui = document.createElement('div'));
        div.className = 'mood-renderer';

        this.refresh(params);
    }

    getGui() {
        return this.eGui;
    }

    refresh(params: ICellRendererParams): boolean {
        if (params.value === this.mood) {
            return true;
        }

        this.mood = params.value;

        if (this.mood !== '' || this.mood !== undefined) {
            const isHappy = params.value === 'Happy';
            const imgUrl = 'https://www.ag-grid.com/example-assets/smileys/' + (isHappy ? 'happy.png' : 'sad.png');
            // the alt text is what screen readers announce for the cell
            this.eGui.innerHTML = `<img width="20px" src="${imgUrl}" alt="${isHappy ? 'Happy' : 'Sad'}" />`;
            return true;
        }

        return false;
    }
}
