import { _isHorizontalScrollShowing, _isVerticalScrollShowing, _loadTemplate } from 'ag-stack';

import type { NamedBean } from '../../context/bean';
import { BeanStub } from '../../context/beanStub';
import type { ComponentType } from '../../interfaces/iUserCompDetails';
import type { ICellRendererComp, ICellRendererParams } from '../../rendering/cellRenderers/iCellRenderer';
import { _createElement } from '../../utils/element';

export class AgComponentUtils extends BeanStub implements NamedBean {
    beanName = 'agCompUtils' as const;

    public adaptFunction(type: ComponentType, jsCompFunc: any): any {
        if (!type.supportsJsFunction) {
            return null;
        }

        // a function can return text unrelated to the cell value, so don't opt it into automatic previews
        const measureText = this.gos.get('tooltipShowMode') === 'whenTruncated';
        class Adapter implements ICellRendererComp {
            private eGui: HTMLElement;

            refresh(): boolean {
                return false;
            }

            getGui(): HTMLElement {
                return this.eGui;
            }

            init?(params: ICellRendererParams): void {
                let isPlainText = false;
                if (measureText) {
                    // Before the call, so the function's own check wins. Absent for components other than cell renderers.
                    params.setTooltipTruncationCheck?.(() =>
                        isPlainText ? isPlainTextTruncated(this.eGui) : undefined
                    );
                }
                const callbackResult: string | HTMLElement = jsCompFunc(params);
                const type = typeof callbackResult;
                if (type === 'string' || type === 'number' || type === 'boolean') {
                    this.eGui = _loadTemplate('<span>' + callbackResult + '</span>');
                    isPlainText = true;
                    return;
                }
                if (callbackResult == null) {
                    this.eGui = _createElement({ tag: 'span' });
                    return;
                }
                this.eGui = callbackResult as HTMLElement;
            }
        }

        return Adapter;
    }
}

function isPlainTextTruncated(span: HTMLElement): boolean | undefined {
    // the parent clips the inline span. HTML returned by a renderer may clip its own content instead.
    const label = span.parentElement;
    if (!label || span.childElementCount) {
        return undefined;
    }
    return _isHorizontalScrollShowing(label) || _isVerticalScrollShowing(label);
}
