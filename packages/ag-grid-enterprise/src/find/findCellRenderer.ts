import { _clearElement, _isHorizontalScrollShowing, _isVerticalScrollShowing, _toString } from 'ag-stack';

import type { AgColumn, ElementParams, ICellRenderer, ICellRendererParams } from 'ag-grid-community';
import { Component, _createElement } from 'ag-grid-community';

const FindCellRendererElement: ElementParams = { tag: 'span', cls: 'ag-find-cell' };
export class FindCellRenderer extends Component implements ICellRenderer {
    constructor() {
        super(FindCellRendererElement);
    }

    public init(params: ICellRendererParams): void {
        params.setTooltipTruncationCheck?.(() => this.isClipped());
        this.refresh(params);
    }

    /** A group label around this renderer can clip wrapped lines. */
    private isClipped(): boolean {
        const eGui = this.getGui();
        const label = eGui.parentElement;
        return (
            _isHorizontalScrollShowing(eGui) ||
            (!!label && (_isHorizontalScrollShowing(label) || _isVerticalScrollShowing(label)))
        );
    }

    public refresh(params: ICellRendererParams): boolean {
        const { node, column } = params;
        const { findSvc, valueSvc } = this.beans;
        const agColumn = column as AgColumn | undefined;
        // For a "Show Values As" cell, render and highlight the transformed value (e.g. `25.00%`) that findService
        // searched — not the raw value — so the highlight lands on what Find matched.
        const { value, valueFormatted } = valueSvc.getValueForDisplay({
            column: agColumn,
            node,
            includeValueFormatted: true,
            from: 'edit',
            transformValues: agColumn?.showValuesAs != null,
        });
        const displayValue = valueFormatted ?? value ?? '';
        const eGui = this.getGui();
        _clearElement(eGui);
        const parts = findSvc?.getParts({ value: displayValue, node, column: column ?? null });
        if (!parts) {
            eGui.textContent = _toString(displayValue) ?? '';
            eGui.classList.remove('ag-find-cell-active-match');
        } else {
            let hasActiveMatch = false;
            for (const { value, match, activeMatch } of parts) {
                const content = _toString(value) ?? '';
                if (match) {
                    const element = _createElement({ tag: 'mark', cls: 'ag-find-match' });
                    element.textContent = content;
                    if (activeMatch) {
                        element.classList.add('ag-find-active-match');
                        element.setAttribute('aria-current', 'true');
                        hasActiveMatch = true;
                    }
                    eGui.appendChild(element);
                } else {
                    eGui.appendChild(document.createTextNode(content));
                }
            }
            eGui.classList.toggle('ag-find-cell-active-match', hasActiveMatch);
        }
        return true;
    }
}
