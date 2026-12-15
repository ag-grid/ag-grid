import type { ICellEditorComp, ICellEditorParams } from 'ag-grid-community';

export class MoodEditor implements ICellEditorComp {
    mood!: string;
    container!: any;
    happyImg: any;
    sadImg: any;

    onKeyDown(event: any) {
        const key = event.key;
        if (
            key === 'ArrowLeft' || // left
            key === 'ArrowRight'
        ) {
            // right
            this.toggleMood();
            event.stopPropagation();
        }
    }

    toggleMood() {
        this.selectMood(this.mood === 'Happy' ? 'Sad' : 'Happy');
        this.getSelectedImg().focus();
    }

    init(params: ICellEditorParams) {
        this.container = document.createElement('div');
        this.container.className = 'mood';
        // a radio group, so screen readers announce the faces as a choice of mood
        this.container.setAttribute('role', 'radiogroup');
        this.container.setAttribute('aria-label', 'Mood');

        this.happyImg = document.createElement('img');
        this.happyImg.src = 'https://www.ag-grid.com/example-assets/smileys/happy.png';
        this.happyImg.alt = 'Happy';
        this.happyImg.setAttribute('role', 'radio');
        this.happyImg.className = 'default';

        this.sadImg = document.createElement('img');
        this.sadImg.src = 'https://www.ag-grid.com/example-assets/smileys/sad.png';
        this.sadImg.alt = 'Sad';
        this.sadImg.setAttribute('role', 'radio');
        this.sadImg.className = 'default';

        this.container.appendChild(this.happyImg);
        this.container.appendChild(this.sadImg);

        this.happyImg.addEventListener('click', () => {
            this.selectMood('Happy');
            params.stopEditing();
        });
        this.sadImg.addEventListener('click', () => {
            this.selectMood('Sad');
            params.stopEditing();
        });
        this.container.addEventListener('keydown', (event: any) => {
            this.onKeyDown(event);
        });

        this.selectMood(params.value);
    }

    selectMood(mood: string) {
        this.mood = mood;
        this.setSelected(this.happyImg, mood === 'Happy');
        this.setSelected(this.sadImg, mood === 'Sad');
    }

    setSelected(img: HTMLImageElement, selected: boolean) {
        img.className = selected ? 'selected' : 'default';
        img.setAttribute('aria-checked', String(selected));
        // only the chosen face is in the tab order, the arrow keys move between the faces
        img.tabIndex = selected ? 0 : -1;
    }

    getSelectedImg(): HTMLImageElement {
        return this.mood === 'Happy' ? this.happyImg : this.sadImg;
    }

    // gets called once when grid ready to insert the element
    getGui() {
        return this.container;
    }

    afterGuiAttached() {
        this.getSelectedImg().focus();
    }

    getValue() {
        return this.mood;
    }

    // any cleanup we need to be done here
    destroy() {}
}
