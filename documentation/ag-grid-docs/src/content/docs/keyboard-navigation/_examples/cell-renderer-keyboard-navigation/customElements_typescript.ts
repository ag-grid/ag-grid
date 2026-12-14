import type { ICellRendererComp, ICellRendererParams } from 'ag-grid-community';

export class CustomElements implements ICellRendererComp {
    eGui: HTMLElement | undefined;

    init(params: ICellRendererParams) {
        const eGui = document.createElement('div');
        eGui.classList.add('custom-element');
        eGui.innerHTML = `
        <button>Age: <span data-ref="eAge"></span></button>
        <input data-ref="eCountry"/>
        <a data-ref="eSport" target="_blank"></a>
    `;

        eGui.querySelector('[data-ref="eAge"]')!.textContent = params.data.age ? params.data.age : '?';
        eGui.querySelector<HTMLInputElement>('[data-ref="eCountry"]')!.value = params.data.country
            ? params.data.country
            : '';
        const eSport = eGui.querySelector<HTMLAnchorElement>('[data-ref="eSport"]')!;
        eSport.href = `https://www.google.com/search?q=${encodeURIComponent(params.data.sport)}`;
        eSport.textContent = params.data.sport;

        this.eGui = eGui;
    }

    getGui() {
        return this.eGui!;
    }

    refresh(params: ICellRendererParams): boolean {
        return false;
    }
}
