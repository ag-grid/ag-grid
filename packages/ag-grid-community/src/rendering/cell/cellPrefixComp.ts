import { InnerComponentFeature } from '../../components/framework/innerComponentFeature';
import type { UserCompDetails } from '../../interfaces/iUserCompDetails';
import { Component } from '../../widgets/component';
import type { ICellRendererComp, ICellRendererParams } from '../cellRenderers/iCellRenderer';

/** Holds the `cellPrefixRenderer` before the cell value, as one of the cell's controls. */
export class CellPrefixComp extends Component {
    private feature: InnerComponentFeature<ICellRendererParams, ICellRendererComp>;

    constructor(private readonly getDetails: () => UserCompDetails<ICellRendererComp> | undefined) {
        super({ tag: 'span', cls: 'ag-cell-prefix', role: 'presentation' });
    }

    public postConstruct(): void {
        const eGui = this.getGui();
        this.feature = this.createManagedBean(
            new InnerComponentFeature(eGui, {
                getDetails: this.getDetails,
                renderFallback: () => eGui.replaceChildren(),
            })
        );
        this.feature.refresh();
    }

    public refresh(): void {
        this.feature.refresh();
    }
}
