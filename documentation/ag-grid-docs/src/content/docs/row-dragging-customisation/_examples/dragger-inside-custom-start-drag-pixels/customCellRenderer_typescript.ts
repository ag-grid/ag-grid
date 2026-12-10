import type { ICellRendererComp, ICellRendererParams } from 'ag-grid-community';

function escapeHtml(value: unknown): string {
    return String(value).replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);
}

export class CustomCellRenderer implements ICellRendererComp {
    eGui: any;

    init(params: ICellRendererParams) {
        this.eGui = document.createElement('div');
        this.eGui.classList.add('my-custom-cell-renderer');
        this.eGui.innerHTML =
            /* html */
            `<div class="athlete-info">
            <span>${escapeHtml(params.data.athlete)}</span>
            <span>${escapeHtml(params.data.country)}</span>
        </div>
        <span>${escapeHtml(params.data.year)}</span>`;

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
