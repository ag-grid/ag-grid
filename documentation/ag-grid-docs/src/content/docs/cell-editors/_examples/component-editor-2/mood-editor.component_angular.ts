import { NgClass } from '@angular/common';
import type { AfterViewInit, ElementRef } from '@angular/core';
import { Component, ViewChild } from '@angular/core';

import type { ICellEditorAngularComp } from 'ag-grid-angular';

@Component({
    standalone: true,
    imports: [NgClass],
    template: `
        <!-- a radio group, so screen readers announce the faces as a choice of mood -->
        <div class="mood" role="radiogroup" aria-label="Mood" (keydown)="onKeyDown($event)">
            <!-- only the chosen face is in the tab order, the arrow keys move between the faces -->
            <img
                #happyImg
                src="https://www.ag-grid.com/example-assets/smileys/happy.png"
                alt="Happy"
                role="radio"
                [attr.aria-checked]="happy"
                [tabIndex]="happy ? 0 : -1"
                (click)="onClick(true)"
                [ngClass]="{ selected: happy, default: !happy }"
            />
            <img
                #sadImg
                src="https://www.ag-grid.com/example-assets/smileys/sad.png"
                alt="Sad"
                role="radio"
                [attr.aria-checked]="!happy"
                [tabIndex]="happy ? -1 : 0"
                (click)="onClick(false)"
                [ngClass]="{ selected: !happy, default: happy }"
            />
        </div>
    `,
    styles: [
        `
            .mood {
                border-radius: 15px;
                border: 1px solid grey;
                background-color: #e6e6e6;
                padding: 15px;
                text-align: center;
                display: inline-block;
                outline: none;
            }

            .default {
                padding-left: 10px;
                padding-right: 10px;
                border: 1px solid transparent;
                padding: 4px;
            }

            .selected {
                padding-left: 10px;
                padding-right: 10px;
                border: 1px solid lightgreen;
                padding: 4px;
            }
        `,
    ],
})
export class MoodEditor implements ICellEditorAngularComp, AfterViewInit {
    private params: any;

    @ViewChild('happyImg') public happyImg!: ElementRef<HTMLImageElement>;
    @ViewChild('sadImg') public sadImg!: ElementRef<HTMLImageElement>;
    public happy = false;

    // dont use afterGuiAttached for post gui events - hook into ngAfterViewInit instead for this
    ngAfterViewInit() {
        window.setTimeout(() => {
            this.focusSelected();
        });
    }

    agInit(params: any): void {
        this.params = params;
        this.setHappy(params.value === 'Happy');
    }

    getValue(): any {
        return this.happy ? 'Happy' : 'Sad';
    }

    isPopup(): boolean {
        return true;
    }

    setHappy(happy: boolean): void {
        this.happy = happy;
    }

    toggleMood(): void {
        this.setHappy(!this.happy);
        this.focusSelected();
    }

    focusSelected(): void {
        (this.happy ? this.happyImg : this.sadImg).nativeElement.focus();
    }

    onClick(happy: boolean) {
        this.setHappy(happy);
        this.params.stopEditing();
    }

    onKeyDown(event: any): void {
        const key = event.key;
        if (
            key == 'ArrowLeft' || // left
            key == 'ArrowRight'
        ) {
            // right
            this.toggleMood();
            event.stopPropagation();
        }
    }
}
