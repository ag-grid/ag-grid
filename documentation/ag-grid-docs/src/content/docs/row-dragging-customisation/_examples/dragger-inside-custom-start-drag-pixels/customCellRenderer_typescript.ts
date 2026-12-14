import type { ICellRendererComp, ICellRendererParams } from 'ag-grid-community';

export class CustomCellRenderer implements ICellRendererComp {
    eGui: any;

    init(params: ICellRendererParams) {
        this.eGui = document.createElement('div');
        this.eGui.classList.add('my-custom-cell-renderer');
        this.eGui.innerHTML =
            /* html */
            `<div class="athlete-info">
            <span data-ref="eAthlete"></span>
            <span data-ref="eCountry"></span>
        </div>
        <span data-ref="eYear"></span>`;

        this.eGui.querySelector('[data-ref="eAthlete"]').textContent = params.data.athlete;
        this.eGui.querySelector('[data-ref="eCountry"]').textContent = params.data.country;
        this.eGui.querySelector('[data-ref="eYear"]').textContent = params.data.year;

        // creates the row dragger element
        const rowDragger = document.createElement('i');
        rowDragger.classList.add('fas', 'fa-arrows-alt-v');
        this.eGui.appendChild(rowDragger);

        // registers as a row dragger
        params.registerRowDragger(rowDragger, 0);
    }

    getGui() {
        return this.eGui;
    }

    refresh(params: ICellRendererParams): boolean {
        return false;
    }
}
