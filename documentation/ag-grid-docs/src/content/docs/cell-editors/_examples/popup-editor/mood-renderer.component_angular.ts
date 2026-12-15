import { ChangeDetectionStrategy, Component, signal } from '@angular/core';

import type { ICellRendererAngularComp } from 'ag-grid-angular';
import type { ICellRendererParams } from 'ag-grid-community';

@Component({
    standalone: true,
    changeDetection: ChangeDetectionStrategy.OnPush,
    // the alt text is what screen readers announce for the cell
    template: `<div class="mood-renderer"><img width="20px" [src]="imgForMood()" [alt]="mood()" /></div>`,
})
export class MoodRenderer implements ICellRendererAngularComp {
    imgForMood = signal<string>('');
    mood = signal<string>('');

    agInit(params: ICellRendererParams): void {
        this.setMood(params);
    }

    refresh(params: ICellRendererParams): boolean {
        this.setMood(params);
        return true;
    }

    private setMood(params: ICellRendererParams) {
        const isHappy = params.value === 'Happy';
        const imgUrl = 'https://www.ag-grid.com/example-assets/smileys/' + (isHappy ? 'happy.png' : 'sad.png');
        this.imgForMood.set(imgUrl);
        this.mood.set(isHappy ? 'Happy' : 'Sad');
    }
}
