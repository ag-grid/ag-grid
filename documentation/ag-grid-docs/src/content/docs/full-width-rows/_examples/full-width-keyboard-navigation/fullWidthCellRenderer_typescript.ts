import type { ICellRendererComp, ICellRendererParams } from 'ag-grid-community';

export class FullWidthCellRenderer implements ICellRendererComp {
    private eGui: HTMLElement | undefined;

    init(params: ICellRendererParams) {
        const eGui = document.createElement('div');
        eGui.classList.add('full-width-panel');
        eGui.innerHTML = `
            <button><img data-ref="eFlag" width="15" height="10"></button>
            <input data-ref="eName"/>
            <a data-ref="eLanguage" target="_blank"></a>
        `;

        eGui.querySelector<HTMLImageElement>('[data-ref="eFlag"]')!.src =
            `https://www.ag-grid.com/example-assets/flags/${params.data.code}.png`;
        eGui.querySelector<HTMLInputElement>('[data-ref="eName"]')!.value = params.data.name;
        const eLanguage = eGui.querySelector<HTMLAnchorElement>('[data-ref="eLanguage"]')!;
        eLanguage.href = `https://www.google.com/search?q=${encodeURIComponent(params.data.language)}`;
        eLanguage.textContent = params.data.language;

        this.eGui = eGui;
    }

    getGui() {
        return this.eGui!;
    }

    refresh(params: ICellRendererParams): boolean {
        return false;
    }
}
