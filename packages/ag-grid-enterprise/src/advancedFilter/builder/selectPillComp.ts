import {
    _addOrRemoveAttribute,
    _getActiveDomElement,
    _getInnerWidth,
    _isEventFromPrintableCharacter,
    _setAriaActiveDescendant,
    _setAriaAutoComplete,
    _setAriaLabel,
    _setAriaLabelledBy,
    _setAriaRole,
    _setDisplayed,
} from 'ag-stack';

import type { ElementParams, RichSelectParams } from 'ag-grid-community';
import { AgInputTextFieldSelector, KeyCode, _stopPropagationForAgGrid } from 'ag-grid-community';

import { AgRichSelect } from '../../widgets/agRichSelect';
import type { AutocompleteEntry } from '../autocomplete/autocompleteParams';

interface SelectPillParams extends Omit<RichSelectParams<AutocompleteEntry>, 'selectedTick'> {
    getEditorParams: () => { values?: any[] };
    wrapperClassName: string;
    ariaLabel: string;
    /** Caps how wide the picker may grow: wider than the builder itself and a dropdown reads as a second panel. */
    eBuilder: HTMLElement;
    maxPickerWidth?: number;
}

const SelectPillElement: ElementParams = {
    tag: 'div',
    cls: 'ag-picker-field ag-advanced-filter-builder-pill-wrapper',
    role: 'presentation',
    children: [
        { tag: 'div', ref: 'eLabel' },
        {
            tag: 'div',
            ref: 'eWrapper',
            cls: 'ag-wrapper ag-advanced-filter-builder-pill ag-picker-collapsed',
            children: [
                {
                    tag: 'div',
                    ref: 'eDisplayField',
                    cls: 'ag-picker-field-display ag-advanced-filter-builder-pill-display',
                },
                { tag: 'ag-input-text-field', ref: 'eInput', cls: 'ag-rich-select-field-input' },
                {
                    tag: 'span',
                    ref: 'eDeselect',
                    cls: 'ag-rich-select-deselect-button ag-picker-field-icon',
                    role: 'presentation',
                },
                { tag: 'div', ref: 'eIcon', cls: 'ag-picker-field-icon', attrs: { 'aria-hidden': 'true' } },
            ],
        },
    ],
};
export class SelectPillComp extends AgRichSelect<AutocompleteEntry> {
    /** Characters typed on the closed pill, which start the search once the deferred picker opens. */
    private pendingSearch = '';
    /** While the picker is open the search input, not the pill, is the focused combobox. */
    private searching = false;
    /** The pill's own tab stop, handed to the search input while the picker is open. */
    private wrapperTabIndex: string | null = null;

    constructor(private readonly params: SelectPillParams) {
        super({
            ...params,
            selectedTick: true,
            template: SelectPillElement,
            agComponents: [AgInputTextFieldSelector],
        });
    }

    public override getFocusableElement(): HTMLElement {
        return this.searching ? this.eInput.getFocusableElement() : this.eWrapper;
    }

    public override showPicker(): void {
        // avoid focus handling issues with multiple rich selects
        setTimeout(() => {
            const searchable = !!this.params.allowTyping && this.isAlive();
            if (searchable) {
                // Focus entering the builder dialog brings the dialog to the front, so the input takes focus
                // before the list opens rather than after, when the dialog would cover it.
                this.setSearchInputShown(true);
            }
            super.showPicker();
            if (searchable && !this.isPickerDisplayed) {
                this.setSearchInputShown(false);
            }
        });
    }

    public override hidePicker(): void {
        // avoid focus handling issues with multiple rich selects
        setTimeout(() => super.hidePicker());
    }

    public override postConstruct(): void {
        super.postConstruct();

        const { wrapperClassName, ariaLabel, allowTyping } = this.params;

        this.eWrapper.classList.add(wrapperClassName);
        _setAriaLabelledBy(this.eWrapper, '');
        _setAriaLabel(this.eWrapper, ariaLabel);

        if (allowTyping) {
            // A closed pill reads as a pill: the search input only replaces it while the picker is open.
            this.eWrapper.classList.remove('ag-rich-select-typing-single');
            this.setSearchInputShown(false);
            const eInputEl = this.eInput.getInputElement();
            _setAriaRole(eInputEl, 'combobox');
            _setAriaLabel(eInputEl, ariaLabel);
            _setAriaAutoComplete(eInputEl, 'list');
        }
    }

    protected override keepsDisplayFieldWhenTyping(): boolean {
        return true;
    }

    protected override toggleExpandedStyles(expanded: boolean): void {
        super.toggleExpandedStyles(expanded);
        if (this.params.allowTyping && this.isAlive()) {
            if (expanded) {
                this.startSearch();
            }
            this.setSearchInputShown(expanded);
        }
    }

    protected override onKeyDown(event: KeyboardEvent): void {
        // Typing on the closed pill opens it and searches, as a combobox does.
        if (this.params.allowTyping && !this.isPickerDisplayed && _isEventFromPrintableCharacter(event)) {
            event.preventDefault();
            _stopPropagationForAgGrid(event);
            const opening = this.pendingSearch !== '';
            this.pendingSearch += event.key;
            if (!opening) {
                this.showPicker();
            }
            return;
        }
        if (this.searching && event.key === KeyCode.TAB && event.shiftKey) {
            // The pill sits just before its input in the tab order, so Shift+Tab steps back from the pill itself.
            this.setSearchInputShown(false);
        }
        super.onKeyDown(event);
    }

    /** Each search starts from the full list, with the current column as the hint, plus any keys typed to open it. */
    private startSearch(): void {
        const { eInput, eDisplayField, pendingSearch } = this;
        eInput.setValue('', true).setInputPlaceholder(eDisplayField.textContent ?? '');
        this.searchTextFromString('');
        if (pendingSearch) {
            this.pendingSearch = '';
            eInput.setValue(pendingSearch);
        }
    }

    private setSearchInputShown(shown: boolean): void {
        const { eInput, eDisplayField, eWrapper } = this;
        const eInputEl = eInput.getInputElement();
        const inputHadFocus = _getActiveDomElement(this.beans) === eInputEl;
        if (shown !== this.searching) {
            // One combobox and one tab stop at a time: the pill hands both to the search input while open.
            _setAriaRole(eWrapper, shown ? null : 'combobox');
            if (shown) {
                this.wrapperTabIndex = eWrapper.getAttribute('tabindex');
                eWrapper.setAttribute('tabindex', '-1');
                // The search input fills the pill as it is, so opening it doesn't push the pills after it along.
                eWrapper.style.width = `${eWrapper.getBoundingClientRect().width}px`;
            } else {
                _addOrRemoveAttribute(eWrapper, 'tabindex', this.wrapperTabIndex);
                eWrapper.style.width = '';
            }
        }
        this.searching = shown;
        _setDisplayed(eDisplayField, !shown);
        eInput.setDisplayed(shown);
        if (shown) {
            if (!inputHadFocus) {
                eInputEl.focus();
            }
        } else {
            this.pendingSearch = '';
            _setAriaActiveDescendant(eInputEl, null);
            _addOrRemoveAttribute(eInputEl, 'data-active-option', null);
            if (inputHadFocus) {
                eWrapper.focus();
            }
        }
    }

    protected override createPickerComponent() {
        if (!this.values) {
            const { values } = this.params.getEditorParams();
            this.setValues(values!);
            const key = (this.value as AutocompleteEntry).key;
            const value = values!.find((value) => value.key === key) ?? {
                key,
                displayValue: (this.value as AutocompleteEntry).displayValue,
            };
            this.value = value;
        }

        const listComponent = super.createPickerComponent();
        // Opening reseeds the picker's width from `minPickerWidth`, so both the cap and the arming are per-open.
        const maxWidth = Math.min(this.params.maxPickerWidth ?? Infinity, _getInnerWidth(this.params.eBuilder));
        listComponent.setContentWidthCallback((width) => this.growPickerToContent(width, maxWidth));
        return listComponent;
    }

    /** The pill's width reflects the current value, not the options it lists, so size the picker from the rows. */
    private growPickerToContent(width: number, maxWidth: number): boolean {
        const ePicker = this.pickerComponent?.getGui();
        if (!ePicker) {
            return true; // nothing was measured, which is not the same as no room left
        }

        const target = Math.min(width, maxWidth);
        // The seeded `min-width` is the floor, so reading it back is what keeps a narrower row from shrinking it.
        if (target > Number.parseFloat(ePicker.style.minWidth || '0')) {
            ePicker.style.minWidth = `${target}px`;
            this.alignPickerToComponent();
        }

        return target < maxWidth;
    }

    protected override onEnterKeyDown(event: KeyboardEvent): void {
        _stopPropagationForAgGrid(event);
        if (this.isPickerDisplayed) {
            super.onEnterKeyDown(event);
        } else {
            event.preventDefault();
            this.showPicker();
        }
    }
}
