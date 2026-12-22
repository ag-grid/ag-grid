import { RefPlaceholder, _setAriaRole, _setDisplayed, _setVisible } from 'ag-stack';

import type {
    ElementParams,
    GroupCellRendererParams,
    ICellRendererComp,
    IGroupCellRenderer,
    UserCompDetails,
} from 'ag-grid-community';
import { Component, _IS_TEXT_TRUNCATED } from 'ag-grid-community';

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

    private ctrl: GroupCellRendererCtrl;
    private innerCellRenderer: ICellRendererComp | undefined;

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
        this.ctrl = ctrl;
        const fullWidth = !params.colDef;
        const eGui = this.getGui();
        ctrl.init(compProxy, eGui, this.eCheckbox, this.eExpanded, this.eContracted, this.constructor, params);

        if (fullWidth) {
            _setAriaRole(eGui, ctrl.getCellAriaRole());
        }
    }

    public [_IS_TEXT_TRUNCATED](): boolean | undefined {
        return this.ctrl.isTextTruncated(this.eValue, this.innerCellRenderer);
    }

    public refresh(): boolean {
        return false;
    }

    public override destroy(): void {
        this.innerCellRenderer = this.destroyBean(this.innerCellRenderer);
        super.destroy();
    }

    private setRenderDetails(compDetails: UserCompDetails | undefined, valueToDisplay: any): void {
        if (compDetails) {
            compDetails.newAgStackInstance().then((comp) => {
                if (!comp) {
                    return;
                }
                if (!this.isAlive()) {
                    this.destroyBean(comp);
                    return;
                }
                this.innerCellRenderer = comp;
                this.eValue.appendChild(comp.getGui());
            });
        } else {
            // eslint-disable-next-line no-restricted-properties -- Could swap to textContent, but could be a breaking change
            this.eValue.innerText = valueToDisplay;
        }
    }
}
