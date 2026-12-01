import type { ITooltipFeature } from 'ag-stack';
import { RefPlaceholder, _addManagedElementListeners, _setAriaLabel, _setDisplayed } from 'ag-stack';

import type {
    AgEvent,
    ComponentSelector,
    DragAndDropIcon,
    DragItem,
    DragSourceType,
    DropTarget,
    ElementParams,
    GridDragSource,
    HeaderTooltipCallbackParams,
    ResolvedTooltip,
    TooltipFeature,
    TooltipLocation,
    TooltipSourceParams,
} from 'ag-grid-community';
import { Component, KeyCode, TouchListener, _addGridCommonParams, _createIconNoSpan } from 'ag-grid-community';

type PillDragCompEvent = 'columnRemove';

const PillDragCompElement: ElementParams = {
    tag: 'span',
    role: 'option',
    children: [
        {
            tag: 'span',
            ref: 'eDragHandle',
            cls: 'ag-drag-handle ag-column-drop-cell-drag-handle',
            role: 'presentation',
        },
        { tag: 'span', ref: 'eText', cls: 'ag-column-drop-cell-text', attrs: { 'aria-hidden': 'true' } },
        { tag: 'span', ref: 'eButton', cls: 'ag-column-drop-cell-button', role: 'presentation' },
    ],
};
export abstract class PillDragComp<TItem> extends Component<PillDragCompEvent> {
    private readonly eText: HTMLElement = RefPlaceholder;
    protected readonly eDragHandle: HTMLElement = RefPlaceholder;
    private readonly eButton: HTMLElement = RefPlaceholder;

    public abstract getItem(): TItem;
    public abstract isMovable(): boolean;

    protected abstract getDisplayName(): string;
    protected abstract getAriaDisplayName(): string;
    protected abstract getTooltip(params: HeaderTooltipCallbackParams): ResolvedTooltip;
    protected abstract createGetDragItem(): () => DragItem<TItem>;
    protected abstract getDragSourceType(): DragSourceType;
    private tooltipFeature?: TooltipFeature;
    private dragTooltip?: ITooltipFeature;
    private removeTooltip?: ITooltipFeature;

    constructor(
        private readonly dragSourceDropTarget: DropTarget,
        private readonly ghost: boolean,
        private readonly horizontal: boolean,
        protected template?: ElementParams,
        protected agComponents?: ComponentSelector[]
    ) {
        super();
    }

    public postConstruct(): void {
        this.setTemplate(this.template ?? PillDragCompElement, this.agComponents);
        const eGui = this.getGui();

        const { beans, eDragHandle, eText, eButton } = this;

        this.addElementClasses(eGui);
        this.addElementClasses(eDragHandle, 'drag-handle');
        this.addElementClasses(eText, 'text');

        eDragHandle.appendChild(_createIconNoSpan('columnDrag', beans)!);

        if (this.hasRemoveButton()) {
            this.addElementClasses(eButton, 'button');
            eButton.appendChild(_createIconNoSpan('cancel', beans)!);
        }

        this.tooltipFeature = this.createOptionalManagedBean(
            beans.tooltipSvc?.createTooltip({
                getGui: () => this.getGui(),
                getTextElement: () => eText,
                getLocation: () => this.getTooltipLocation(),
                getTooltip: () => {
                    const params = { ...this.getTooltipParams(), value: this.getDisplayName() };
                    return {
                        ...this.getTooltip(
                            _addGridCommonParams<HeaderTooltipCallbackParams>(this.gos, {
                                location: this.getTooltipLocation(),
                                ...params,
                            })
                        ),
                        params,
                    };
                },
            })
        );

        this.setupComponents();

        if (!this.ghost) {
            this.dragTooltip = this.addTooltip({
                getGui: () => eDragHandle,
                getLocation: () => this.getTooltipLocation(),
                control: 'drag',
                getTooltip: () => ({
                    value: this.isDraggable() ? this.getLocaleTextFunc()('tooltipDragToMove', 'Drag to move') : null,
                    params: this.getTooltipParams(),
                }),
            });
        }

        if (!this.ghost && this.hasRemoveButton()) {
            this.removeTooltip = this.addTooltip({
                getGui: () => eButton,
                getLocation: () => this.getTooltipLocation(),
                control: 'remove',
                getTooltip: () => ({
                    value: this.isRemovable()
                        ? this.getLocaleTextFunc()('advancedFilterBuilderRemoveButtonTooltip', 'Remove')
                        : null,
                    params: this.getTooltipParams(),
                }),
            });
        }

        if (!this.ghost && this.isDraggable()) {
            this.addDragSource();
        }

        this.setupAria();

        this.setupTooltip();
        this.activateTabIndex();

        this.refreshDraggable();
    }

    protected isDraggable(): boolean {
        return true;
    }

    protected refreshDraggable(): void {
        this.eDragHandle.classList.toggle('ag-column-select-column-readonly', !this.isDraggable());
        this.dragTooltip?.refreshTooltip();
    }

    protected setupAria() {
        const translate = this.getLocaleTextFunc();

        const ariaInstructions = [this.getAriaDisplayName()];

        this.addAdditionalAriaInstructions(ariaInstructions, translate);

        _setAriaLabel(this.getGui(), ariaInstructions.join(translate('ariaAnnouncementSeparator', '. ')));
    }

    protected addAdditionalAriaInstructions(
        ariaInstructions: string[],
        translate: (key: string, defaultValue: string) => string
    ): void {
        if (this.isRemovable()) {
            const deleteAria = translate('ariaDropZoneColumnComponentDescription', 'Press DELETE to remove');
            ariaInstructions.push(deleteAria);
        }
    }

    private setupTooltip(): void {
        const refresh = () => {
            this.tooltipFeature?.refreshTooltip();
            this.dragTooltip?.refreshTooltip();
            this.removeTooltip?.refreshTooltip();
        };

        refresh();

        this.addManagedEventListeners({ newColumnsLoaded: refresh });
    }

    protected getTooltipLocation(): TooltipLocation {
        return 'UNKNOWN';
    }

    protected getTooltipParams(): TooltipSourceParams {
        return {};
    }

    protected getDragSourceId(): string | undefined {
        return undefined;
    }

    protected getDefaultIconName(): DragAndDropIcon {
        return 'notAllowed';
    }

    private addDragSource(): void {
        const {
            beans: { dragAndDrop },
            eDragHandle,
        } = this;
        const getDragItem = this.createGetDragItem();
        const defaultIconName = this.getDefaultIconName();
        const dragSource: GridDragSource = {
            type: this.getDragSourceType(),
            sourceId: this.getDragSourceId(),
            eElement: eDragHandle,
            getDefaultIconName: () => defaultIconName,
            getDragItem,
            dragItemName: this.getDisplayName(),
        };

        dragAndDrop?.addDragSource(dragSource, true);
        this.addDestroyFunc(() => dragAndDrop?.removeDragSource(dragSource));
    }

    protected setupComponents(): void {
        this.eText.textContent = this.getDisplayValue();
        this.setupRemove();

        if (this.ghost) {
            this.addCss('ag-column-drop-cell-ghost');
        }
    }

    protected refreshDisplay(): void {
        this.eText.textContent = this.getDisplayValue();
        this.setupAria();
        this.tooltipFeature?.refreshTooltip();
        this.dragTooltip?.refreshTooltip();
        this.removeTooltip?.refreshTooltip();
    }

    protected isRemovable(): boolean {
        return true;
    }

    /** Whether the pill shows a button that removes it. */
    protected hasRemoveButton(): boolean {
        return true;
    }

    protected refreshRemove(): void {
        if (!this.hasRemoveButton()) {
            return;
        }
        _setDisplayed(this.eButton, this.isRemovable());
        this.removeTooltip?.refreshTooltip();
    }

    private setupRemove(): void {
        this.refreshRemove();

        this.addGuiEventListener('keydown', (e: KeyboardEvent) => this.onKeyDown(e));

        if (!this.hasRemoveButton()) {
            return;
        }

        const agEvent: AgEvent<PillDragCompEvent> = { type: 'columnRemove' };

        _addManagedElementListeners(this, this.eButton, {
            click: (mouseEvent: MouseEvent) => {
                // Stop first: the pill's own GUI carries a click-to-sort listener, so a listener that throws
                // must not leak the click up to it.
                mouseEvent.stopPropagation();
                this.dispatchLocalEvent(agEvent);
            },
        });

        const touchListener = new TouchListener(this.eButton);
        this.addManagedListeners(touchListener, {
            tap: () => this.dispatchLocalEvent(agEvent),
        });
        this.addDestroyFunc(touchListener.destroy.bind(touchListener));
    }

    protected onKeyDown(e: KeyboardEvent): void {
        const isDelete = e.key === KeyCode.DELETE;

        if (isDelete) {
            if (this.isRemovable()) {
                e.preventDefault();
                this.dispatchLocalEvent({ type: 'columnRemove' });
            }
        }
    }

    protected getDisplayValue(): string {
        return this.getDisplayName();
    }

    private addElementClasses(el: HTMLElement, suffix?: string) {
        suffix = suffix ? `-${suffix}` : '';
        const direction = this.horizontal ? 'horizontal' : 'vertical';
        el.classList.add(`ag-column-drop-cell${suffix}`, `ag-column-drop-${direction}-cell${suffix}`);
    }

    public override destroy(): void {
        super.destroy();
        (this.dragSourceDropTarget as any) = null;
    }
}
