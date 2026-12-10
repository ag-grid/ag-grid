import type { ICellRendererComp, ICellRendererParams } from 'ag-grid-community';

function escapeHtml(value: unknown): string {
    return String(value).replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);
}

export class FullWidthCellRenderer implements ICellRendererComp {
    private eGui: HTMLElement | undefined;

    init(params: ICellRendererParams) {
        this.eGui = document.createElement('div');
        this.eGui.classList.add('full-width-panel');
        this.eGui.innerHTML = `
            <button><img width="15" height="10" src="https://www.ag-grid.com/example-assets/flags/${escapeHtml(params.data.code)}.png"></button>
            <input value="${escapeHtml(params.data.name)}"/>
            <a href="https://www.google.com/search?q=${encodeURIComponent(params.data.language)}" target="_blank">${escapeHtml(params.data.language)}</a>
        `;
    }

    getGui() {
        return this.eGui!;
    }

    refresh(params: ICellRendererParams): boolean {
        return false;
    }
}
