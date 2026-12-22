import { RefPlaceholder, _setAriaRole, _setDisplayed, _setVisible } from 'ag-stack';

import type {
    ElementParams,
    GroupCellRendererParams,
    ICellRendererComp,
    IGroupCellRenderer,
    UserCompDetails,
} from 'ag-grid-community';
import { Component, InnerComponentFeature } from 'ag-grid-community';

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

    private innerDetails: UserCompDetails<ICellRendererComp> | undefined;
    private valueToDisplay: any;
    private innerFeature: InnerComponentFeature<any, ICellRendererComp>;

    constructor() {
        super(GroupCellRendererElement);
    }

    public init(params: GroupCellRendererParams): void {
        this.innerFeature = this.createManagedBean(
            new InnerComponentFeature<any, ICellRendererComp>(this.eValue, {
                getDetails: () => this.innerDetails,
                renderFallback: () => this.renderValue(),
            })
        );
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
        ctrl.init(
            compProxy,
            eGui,
            this.eCheckbox,
            this.eExpanded,
            this.eContracted,
            this.constructor,
            params,
            this.eValue
        );

        if (fullWidth) {
            _setAriaRole(eGui, ctrl.getCellAriaRole());
        }
    }

    private setRenderDetails(compDetails: UserCompDetails | undefined, valueToDisplay: any): void {
        this.innerDetails = compDetails;
        this.valueToDisplay = valueToDisplay;
        this.innerFeature.refresh();
    }

    private renderValue(): void {
        // eslint-disable-next-line no-restricted-properties -- Could swap to textContent, but could be a breaking change
        this.eValue.innerText = this.valueToDisplay;
    }

    public refresh(): boolean {
        return false;
    }
}
