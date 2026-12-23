import { RefPlaceholder, _clearElement, _setAriaRole, _setDisplayed, _setVisible } from 'ag-stack';

import type {
    ElementParams,
    GroupCellRendererParams,
    ICellRendererComp,
    IGroupCellRenderer,
    UserCompDetails,
} from 'ag-grid-community';
import { Component } from 'ag-grid-community';

import { GroupCellRendererCtrl } from './groupCellRendererCtrl';

const GroupCellRendererElement: ElementParams = {
    tag: 'span',
    cls: 'ag-cell-wrapper',
    children: [
        { tag: 'span', ref: 'eExpanded', cls: 'ag-group-expanded ag-hidden' },
        { tag: 'span', ref: 'eContracted', cls: 'ag-group-contracted ag-hidden' },
        { tag: 'span', ref: 'eCheckbox', cls: 'ag-group-checkbox ag-invisible' },
        { tag: 'span', ref: 'eValue', cls: 'ag-group-value' },
        { tag: 'span', ref: 'eChildCount', cls: 'ag-group-child-count' },
    ],
};

export class GroupCellRenderer extends Component implements ICellRendererComp {
    private readonly eExpanded: HTMLElement = RefPlaceholder;
    private readonly eContracted: HTMLElement = RefPlaceholder;
    private readonly eCheckbox: HTMLElement = RefPlaceholder;
    private readonly eValue: HTMLElement = RefPlaceholder;
    private readonly eChildCount: HTMLElement = RefPlaceholder;

    // this cell renderer
    private innerCellRenderer?: ICellRendererComp;
    private innerCellRendererClass: any;
    private innerCellRendererVersion = 0;

    constructor() {
        super(GroupCellRendererElement);
    }

    public init(params: GroupCellRendererParams): void {
        const compProxy: IGroupCellRenderer = {
            setInnerRenderer: (compDetails, valueToDisplay) => this.setRenderDetails(compDetails, valueToDisplay),
            setChildCount: (count) => (this.eChildCount.textContent = count),
            toggleCss: (cssClass, value) => this.toggleCss(cssClass, value),
            setContractedDisplayed: (expanded) => _setDisplayed(this.eContracted, expanded),
            setExpandedDisplayed: (expanded) => _setDisplayed(this.eExpanded, expanded),
            setCheckboxVisible: (visible) => _setVisible(this.eCheckbox, visible),
            setCheckboxSpacing: (add) => this.eCheckbox.classList.toggle('ag-group-checkbox-spacing', add),
        };

        const ctrl = this.createManagedBean(new GroupCellRendererCtrl());
        const fullWidth = !params.colDef;
        const eGui = this.getGui();
        ctrl.init(compProxy, eGui, this.eCheckbox, this.eExpanded, this.eContracted, this.constructor, params);

        if (fullWidth) {
            _setAriaRole(eGui, ctrl.getCellAriaRole());
        }
    }

    private setRenderDetails(compDetails: UserCompDetails | undefined, valueToDisplay: any): void {
        const version = ++this.innerCellRendererVersion;

        if (!compDetails) {
            this.clearInnerCellRenderer();
            // eslint-disable-next-line no-restricted-properties -- Could swap to textContent, but could be a breaking change
            this.eValue.innerText = valueToDisplay;
            return;
        }

        if (this.refreshInnerCellRenderer(compDetails)) {
            return;
        }

        compDetails.newAgStackInstance().then((comp) => {
            if (!comp) {
                return;
            }
            if (version !== this.innerCellRendererVersion || !this.isAlive()) {
                this.destroyBean(comp);
                return;
            }
            this.clearInnerCellRenderer();
            this.eValue.appendChild(comp.getGui());
            this.innerCellRenderer = comp;
            this.innerCellRendererClass = compDetails.componentClass;
        });
    }

    private refreshInnerCellRenderer({ componentClass, params }: UserCompDetails): boolean {
        const { innerCellRenderer, innerCellRendererClass } = this;
        if (!innerCellRenderer?.refresh || innerCellRendererClass !== componentClass) {
            return false;
        }
        // as for cell renderers, a `refresh` that returns nothing counts as refreshed
        const result: unknown = innerCellRenderer.refresh(params);
        return result === true || result === undefined;
    }

    private clearInnerCellRenderer(): void {
        this.innerCellRenderer = this.destroyBean(this.innerCellRenderer);
        _clearElement(this.eValue);
    }

    public override destroy(): void {
        this.innerCellRenderer = this.destroyBean(this.innerCellRenderer);
        super.destroy();
    }

    public refresh(): boolean {
        return false;
    }
}
