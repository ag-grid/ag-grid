import type { FindPart, ICellRendererComp, ICellRendererParams } from 'ag-grid-community';

import { getLatinText } from './data';

export class FullWidthCellRenderer implements ICellRendererComp {
    eGui!: HTMLElement;

    init(params: ICellRendererParams) {
        // trick to convert string of html into dom object
        const eTemp = document.createElement('div');
        eTemp.innerHTML = this.getTemplate();
        this.eGui = eTemp.firstElementChild as HTMLElement;

        // the flower row shares the same data as the parent row
        const data = params.node.data;
        this.eGui.querySelector<HTMLImageElement>('[data-ref="eFlag"]')!.src =
            `https://www.ag-grid.com/example-assets/large-flags/${data.code}.png`;
        this.eGui.querySelector('[data-ref="eName"]')!.textContent = data.name;
        this.eGui.querySelector('[data-ref="ePopulation"]')!.textContent = data.population;
        this.eGui.querySelector('[data-ref="eLanguage"]')!.textContent = data.language;
        this.eGui.querySelector('[data-ref="eCenter"]')!.append(...this.latinText(params));
    }

    private getTemplate() {
        const template = `<div class="full-width-panel">
                <div class="full-width-flag">
                    <img data-ref="eFlag" border="0">
                </div>
                <div class="full-width-summary">
                    <span data-ref="eName" class="full-width-title"></span><br/>
                    <label><b>Population:</b> <span data-ref="ePopulation"></span></label><br/>
                    <label><b>Language:</b> <span data-ref="eLanguage"></span></label><br/>
                </div>
                <div data-ref="eCenter" class="full-width-center"></div>
            </div>`;

        return template;
    }

    private latinText(params: ICellRendererParams): HTMLParagraphElement[] {
        const { api, node } = params;
        const paragraphs = ['Sample Text in a Paragraph', ...getLatinText()];
        const textParts: FindPart[][] = [];
        let precedingNumMatches = 0;
        for (const paragraph of paragraphs) {
            const parts = api.findGetParts({
                value: paragraph,
                node,
                column: null,
                precedingNumMatches,
            });
            textParts.push(parts);
            precedingNumMatches += parts.filter((part) => part.match).length;
        }
        return textParts.map((parts) => {
            const eParagraph = document.createElement('p');
            for (const { value, match, activeMatch } of parts) {
                if (match) {
                    const eMark = document.createElement('mark');
                    eMark.className = activeMatch ? 'ag-find-match ag-find-active-match' : 'ag-find-match';
                    eMark.textContent = value;
                    eParagraph.append(eMark);
                } else {
                    eParagraph.append(value);
                }
            }
            return eParagraph;
        });
    }

    getGui() {
        return this.eGui;
    }

    refresh(params: ICellRendererParams): boolean {
        return false;
    }
}
