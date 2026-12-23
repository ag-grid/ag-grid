import type { AgBeanCollection, AgElementParams, BaseEvents, BaseProperties, IPropertiesService } from 'ag-stack';
import { AgAbstractComponent, RefPlaceholder, _addManagedElementListeners } from 'ag-stack';

interface PillConfig {
    onKeyDown?: (e?: KeyboardEvent) => void;
    onButtonClick?: (e?: MouseEvent) => void;
}

const AgPillElement: AgElementParams<never> = {
    tag: 'div',
    cls: 'ag-pill',
    role: 'option',
    children: [
        {
            tag: 'span',
            ref: 'eText',
            cls: 'ag-pill-text',
        },
        {
            tag: 'span',
            ref: 'eButton',
            cls: 'ag-button ag-pill-button',
            role: 'presentation',
        },
    ],
};
export class AgPill<
    TBeanCollection extends AgBeanCollection<TProperties, TGlobalEvents, TCommon, TPropertiesService>,
    TProperties extends BaseProperties,
    TGlobalEvents extends BaseEvents,
    TCommon,
    TPropertiesService extends IPropertiesService<TProperties>,
    TComponentSelectorType extends string,
> extends AgAbstractComponent<
    TBeanCollection,
    TProperties,
    TGlobalEvents,
    TCommon,
    TPropertiesService,
    TComponentSelectorType
> {
    private readonly eText: HTMLElement = RefPlaceholder;
    private readonly eButton: HTMLElement = RefPlaceholder;

    constructor(private readonly config: PillConfig) {
        super(AgPillElement);
    }

    public postConstruct() {
        const { config, eButton } = this;
        const { onKeyDown, onButtonClick } = config;

        this.getGui().setAttribute('tabindex', String(this.gos.get('tabIndex')));

        this.addGuiEventListener('focus', () => {
            this.eButton.focus();
        });

        if (onKeyDown) {
            this.addGuiEventListener('keydown', onKeyDown);
        }

        if (onButtonClick) {
            _addManagedElementListeners(this, eButton, {
                click: onButtonClick,
            });
        }
    }

    public toggleCloseButtonClass(className: string, force?: boolean) {
        this.eButton.classList.toggle(className, force);
    }

    public setText(text: string) {
        this.eText.textContent = text;
    }

    public getText(): string | null {
        return this.eText.textContent;
    }
}
