import type { IHeaderParams, IInnerHeaderComponent } from 'ag-grid-community';

export interface ICustomInnerHeaderParams {
    icon: string;
}

export class CustomInnerHeader implements IInnerHeaderComponent {
    private eGui!: HTMLDivElement;

    init(agParams: ICustomInnerHeaderParams & IHeaderParams) {
        const eGui = (this.eGui = document.createElement('div'));
        eGui.classList.add('customInnerHeader');
        this.render(agParams);
    }

    getGui() {
        return this.eGui;
    }

    refresh(params: ICustomInnerHeaderParams & IHeaderParams) {
        this.render(params);
        return true;
    }

    private render(params: ICustomInnerHeaderParams & IHeaderParams) {
        const eGui = this.eGui;
        eGui.textContent = '';

        if (params.icon) {
            const icon = document.createElement('i');
            icon.classList.add('fa', `${params.icon}`);
            eGui.appendChild(icon);
        }

        const textNode = document.createElement('span');
        textNode.textContent = params.displayName;
        eGui.appendChild(textNode);
    }
}
