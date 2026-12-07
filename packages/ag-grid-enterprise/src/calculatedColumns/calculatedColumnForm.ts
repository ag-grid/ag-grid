import {
    RefPlaceholder,
    _addManagedElementListeners,
    _getActiveDomElement,
    _getElementRootNode,
    _setAriaActiveDescendant,
    _setAriaAutoComplete,
    _setAriaControls,
    _setAriaDescribedBy,
    _setAriaExpanded,
    _setAriaHasPopup,
    _setAriaInvalid,
    _setAriaLabel,
    _setAriaRole,
    _setDisplayed,
} from 'ag-stack';

import type {
    CalculatedColumnExpressionPicker,
    CalculatedColumnValidationErrors,
    ElementParams,
    GridFieldSet,
    GridInputTextArea,
    GridInputTextField,
    GridSelect,
    TooltipFeature,
} from 'ag-grid-community';
import {
    AgFieldSetSelector,
    AgInputTextAreaSelector,
    AgInputTextFieldSelector,
    AgSelectSelector,
    Component,
    KeyCode,
    _createElement,
} from 'ag-grid-community';

import { AgAutocompleteList } from '../advancedFilter/autocomplete/agAutocompleteList';
import type { AutocompleteEntry } from '../advancedFilter/autocomplete/autocompleteParams';
import { CalculatedColumnAutocompleteRow } from './calculatedColumnAutocompleteRow';
import type { CalculatedColumnExpressionPresentation } from './calculatedColumnExpressionEditor';
import { CalculatedColumnExpressionEditor } from './calculatedColumnExpressionEditor';
import type {
    CalculatedColumnDataTypeOption,
    CalculatedColumnDraft,
    ColumnSuggestion,
} from './calculatedColumnFormTypes';
import { getDisplayReferenceToken, getOperatorReplacementRange, isInsideStringLiteral } from './calculatedColumnUtils';

export const DEFAULT_DRAFT: Omit<CalculatedColumnDraft, 'colId' | 'headerName'> = {
    cellDataType: 'text',
    calculatedExpression: '',
};

export const DEFAULT_CALCULATED_COLUMN_DATA_TYPES = ['text', 'number', 'date', 'boolean'] as const;
export const DEFAULT_CALCULATED_COLUMN_EXPRESSION_PICKERS = ['columns', 'functions', 'operators'] as const;

const OPERATOR_VALUES = ['+', '-', '*', '/', '^', '&', '=', '<>', '>', '>=', '<', '<='] as const;
const OPERATOR_REPLACEMENT_VALUES = [...OPERATOR_VALUES].sort((a, b) => b.length - a.length);
const OPERATOR_SUGGESTIONS: ColumnSuggestion[] = /* #__PURE__ */ OPERATOR_VALUES.map((operator) => ({
    type: 'operator' as const,
    label: operator,
    value: operator,
}));
const MAX_VISIBLE_SUGGESTIONS = 6;
const CSS_PICKER_SUGGESTION_LIST = 'ag-calculated-column-picker-list';

type CalculatedColumnAutocompleteEntry = AutocompleteEntry & { suggestion: ColumnSuggestion };
type SuggestionSourceType = 'inline' | 'picker';
type FieldFeedback = { message: string | null; tooltip?: TooltipFeature };

/** Search string for an entry: grouped columns render segments, so the matched text and displayed text can differ. */
function getSuggestionSearchValue(suggestion: ColumnSuggestion): string {
    const isGroupedColumn = suggestion.displayPath != null && suggestion.displayPath.length >= 2;
    return isGroupedColumn ? (suggestion.searchText ?? suggestion.label) : suggestion.label;
}

const CalculatedColumnFormElement: ElementParams = {
    tag: 'div',
    cls: 'ag-calculated-column-form',
    children: [
        { tag: 'ag-input-text-field', ref: 'eTitle' },
        {
            tag: 'div',
            ref: 'eTitleError',
            cls: 'ag-aria-description-container',
            attrs: { 'aria-live': 'polite', 'aria-atomic': 'true' },
        },
        { tag: 'ag-select', ref: 'eType' },
        {
            tag: 'div',
            ref: 'eTypeError',
            cls: 'ag-aria-description-container',
            attrs: { 'aria-live': 'polite', 'aria-atomic': 'true' },
        },
        {
            tag: 'div',
            cls: 'ag-calculated-column-expression-wrap',
            children: [
                { tag: 'ag-input-text-area', ref: 'eExpression' },
                {
                    tag: 'div',
                    ref: 'eExpressionError',
                    cls: 'ag-aria-description-container',
                    attrs: { 'aria-live': 'polite', 'aria-atomic': 'true' },
                },
                {
                    tag: 'ag-field-set',
                    cls: 'ag-calculated-column-expression-tools',
                    ref: 'eExpressionTools',
                    children: [
                        {
                            tag: 'button',
                            ref: 'eColumns',
                            cls: 'ag-button ag-standard-button ag-calculated-column-expression-tool',
                        },
                        {
                            tag: 'button',
                            ref: 'eFunctions',
                            cls: 'ag-button ag-standard-button ag-calculated-column-expression-tool',
                        },
                        {
                            tag: 'button',
                            ref: 'eOperators',
                            cls: 'ag-button ag-standard-button ag-calculated-column-expression-tool',
                        },
                    ],
                },
            ],
        },
        {
            tag: 'div',
            ref: 'eActions',
            cls: 'ag-calculated-column-actions',
            children: [
                {
                    tag: 'button',
                    ref: 'eApply',
                    cls: 'ag-button ag-standard-button ag-calculated-column-action ag-calculated-column-action-apply',
                },
                { tag: 'button', ref: 'eCancel', cls: 'ag-button ag-standard-button ag-calculated-column-action' },
            ],
        },
    ],
};

export class CalculatedColumnForm extends Component {
    private readonly eTitle: GridInputTextField = RefPlaceholder;
    private readonly eType: GridSelect<string> = RefPlaceholder;
    private readonly eExpression: GridInputTextArea = RefPlaceholder;
    private readonly eTitleError: HTMLElement = RefPlaceholder;
    private readonly eTypeError: HTMLElement = RefPlaceholder;
    private readonly eExpressionError: HTMLElement = RefPlaceholder;
    private readonly eColumns: HTMLButtonElement = RefPlaceholder;
    private readonly eFunctions: HTMLButtonElement = RefPlaceholder;
    private readonly eOperators: HTMLButtonElement = RefPlaceholder;
    private readonly eApply: HTMLButtonElement = RefPlaceholder;
    private readonly eCancel: HTMLButtonElement = RefPlaceholder;
    private readonly eActions: HTMLElement = RefPlaceholder;
    private readonly eExpressionTools: GridFieldSet = RefPlaceholder;

    private activeReplacement: { start: number; end: number } | null = null;
    private suggestionSource: HTMLElement | null = null;
    private hideSuggestionPopup: (() => void) | undefined;
    private readonly titleFeedback: FieldFeedback = { message: null };
    private readonly typeFeedback: FieldFeedback = { message: null };
    private readonly expressionFeedback: FieldFeedback = { message: null };
    private readonly expressionPickers: ReadonlySet<CalculatedColumnExpressionPicker>;
    /** The open suggestion list, recreated whenever the picker type (column/function/operator) changes. */
    private autocompleteList: AgAutocompleteList | null = null;
    private suggestionType: ColumnSuggestion['type'] | null = null;
    private suggestionSourceType: SuggestionSourceType | null = null;
    private openSuggestions: ColumnSuggestion[] = [];
    private expressionSelection: { start: number; end: number } | null = null;
    private expressionEditor: CalculatedColumnExpressionEditor;

    constructor(
        private draft: CalculatedColumnDraft,
        private readonly dataTypeOptions: CalculatedColumnDataTypeOption[],
        expressionPickers: readonly CalculatedColumnExpressionPicker[],
        private readonly getColumnSuggestions: () => ColumnSuggestion[],
        private readonly getFunctionSuggestions: () => ColumnSuggestion[],
        private readonly inspectExpression: (
            expression: string,
            errors: string[] | null
        ) => CalculatedColumnExpressionPresentation,
        private readonly onValidate: (draft: CalculatedColumnDraft) => CalculatedColumnValidationErrors | null,
        private readonly onApply: (draft: CalculatedColumnDraft) => CalculatedColumnValidationErrors | null,
        private readonly onCancel: () => void,
        private readonly liveApply: boolean,
        private readonly onDraftChange?: (draft: CalculatedColumnDraft) => CalculatedColumnValidationErrors | null,
        private readonly readOnly = false
    ) {
        super(CalculatedColumnFormElement, [
            AgInputTextFieldSelector,
            AgSelectSelector,
            AgInputTextAreaSelector,
            AgFieldSetSelector,
        ]);
        this.expressionPickers = new Set(expressionPickers);
    }

    public postConstruct(): void {
        this.setupFormFields();
        this.setupActionButtons();
        this.setupAria();
        this.setupExpressionEditor();
        if (!this.readOnly) {
            this.addFormFieldListeners();
            this.addActionListeners();
            this.addFormListeners();
            this.addDestroyFunc(() => this.closeSuggestionPopup());
        }
        // colour untouched deferred drafts without validating them; view mode still explains errors
        this.setValidationErrors(this.liveApply || this.readOnly ? this.onValidate(this.draft) : null);
        if (!this.liveApply && (!this.draft.calculatedExpression.trim() || !this.draft.headerName.trim())) {
            this.eApply.disabled = true;
        }
    }

    public hideSuggestions(): void {
        this.activeReplacement = null;
        this.closeSuggestionPopup();
    }

    public refreshValidation(
        validate: (draft: CalculatedColumnDraft) => CalculatedColumnValidationErrors | null
    ): void {
        this.hideSuggestions();
        this.setValidationErrors(validate(this.draft));
    }

    private setupFormFields(): void {
        const translate = this.getLocaleTextFunc();
        const showTypePicker = this.eType.showPicker.bind(this.eType);

        this.eType.showPicker = () => {
            this.hideSuggestions();
            showTypePicker();
        };

        this.eTitle
            .suppressErrorMessage()
            .setLabel(translate('calculatedColumnTitle', 'Title'))
            .setLabelAlignment('top')
            .setValue(this.draft.headerName, true);
        this.eType
            .setLabel(translate('calculatedColumnType', 'Type'))
            .setLabelAlignment('top')
            .addOptions(this.dataTypeOptions)
            .setValue(typeof this.draft.cellDataType === 'string' ? this.draft.cellDataType : undefined, true)
            .setReadOnly(this.readOnly);
        if (this.readOnly) {
            // readonly rather than disabled: the fields stay focusable and their text selectable
            for (const field of [this.eTitle, this.eExpression]) {
                field.getInputElement().readOnly = true;
            }
        }
        this.eExpression
            .suppressErrorMessage()
            .setLabel(translate('calculatedColumnExpression', 'Expression'))
            .setLabelAlignment('top')
            .setAutoComplete(false)
            .setInputPlaceholder(
                this.readOnly ? undefined : translate('calculatedColumnExpressionPlaceholder', 'Type here')
            )
            .setRows(3)
            .setValue(this.draft.calculatedExpression, true);

        this.eExpressionTools
            .setDirection('horizontal')
            .setLabelWidth('flex')
            .setLabel(translate('calculatedColumnExpressionToolsLabel', 'Insert'))
            .setLabelSeparator(':');
    }

    private setupAria(): void {
        this.eExpressionError.id = `ag-calculated-column-expression-error-${this.getCompId()}`;
        this.eTitleError.id = `ag-calculated-column-title-error-${this.getCompId()}`;
        this.eTypeError.id = `ag-calculated-column-type-error-${this.getCompId()}`;
        if (this.readOnly) {
            return;
        }
        const tabIndex = String(this.gos.get('tabIndex'));
        const input = this.eExpression.getInputElement();
        _setAriaAutoComplete(input, 'list');
        _setAriaHasPopup(input, 'listbox');

        const pickerButtons = [this.eColumns, this.eFunctions, this.eOperators];
        for (const button of pickerButtons) {
            button.setAttribute('tabindex', tabIndex);
            // combobox, not button: only a combobox can expose the highlighted option via aria-activedescendant
            _setAriaRole(button, 'combobox');
            _setAriaLabel(button, button.textContent);
            _setAriaHasPopup(button, 'listbox');
            _setAriaExpanded(button, false);
        }
    }

    private setupActionButtons(): void {
        const translate = this.getLocaleTextFunc();

        const actions = ['Columns', 'Functions', 'Operators', 'Apply', 'Cancel'] as const;
        for (const action of actions) {
            const btn = this[`e${action}`];
            btn.textContent = translate(`calculatedColumn${action}`, action);
            btn.type = 'button';
        }

        const hasColumns = !this.readOnly && this.expressionPickers.has('columns');
        const hasFunctions = !this.readOnly && this.expressionPickers.has('functions');
        const hasOperators = !this.readOnly && this.expressionPickers.has('operators');

        _setDisplayed(this.eColumns, hasColumns);
        _setDisplayed(this.eFunctions, hasFunctions);
        _setDisplayed(this.eOperators, hasOperators);
        this.eExpressionTools.setDisplayed(hasColumns || hasFunctions || hasOperators);
        _setDisplayed(this.eActions, !this.liveApply && !this.readOnly);
    }

    private addFormFieldListeners(): void {
        this.eTitle.onValueChange((value) => {
            this.updateDraft({ headerName: value ?? '' });
        });
        this.eType.onValueChange((value) => {
            this.updateDraft({ cellDataType: value ?? this.dataTypeOptions[0]?.value ?? DEFAULT_DRAFT.cellDataType });
        });
        this.eExpression.onValueChange((value) => {
            this.updateDraft({ calculatedExpression: value ?? '' });
            this.refreshContextSuggestions();
        });
    }

    private setupExpressionEditor(): void {
        this.expressionEditor = this.createManagedBean(new CalculatedColumnExpressionEditor(this.eExpression));
        const input = this.eExpression.getInputElement();
        // prevents spellcheck while writing formulas
        input.setAttribute('spellcheck', 'false');

        if (this.readOnly) {
            return;
        }
        _addManagedElementListeners(this, input, {
            click: () => {
                this.rememberExpressionSelection();
                this.refreshContextSuggestions();
            },
            input: () => this.rememberExpressionSelection(),
            keydown: (event: KeyboardEvent) => this.onExpressionKeyDown(event),
            keyup: (event: KeyboardEvent) => this.onExpressionKeyUp(event),
            select: () => this.rememberExpressionSelection(),
        });
    }

    private addActionListeners(): void {
        const expressionPickers = this.expressionPickers;
        const pickerButtons: [CalculatedColumnExpressionPicker, ColumnSuggestion['type'], HTMLButtonElement][] = [
            ['columns', 'column', this.eColumns],
            ['functions', 'function', this.eFunctions],
            ['operators', 'operator', this.eOperators],
        ];
        for (const pickerButton of pickerButtons) {
            const [pickerKey, suggestionType, button] = pickerButton;
            if (expressionPickers.has(pickerKey)) {
                _addManagedElementListeners(this, button, {
                    mousedown: () => this.rememberExpressionSelection(),
                    click: () => this.openPicker(suggestionType, button),
                    keydown: (event: KeyboardEvent) => this.onPickerButtonKeyDown(event, suggestionType, button),
                });
            }
        }
        if (!this.liveApply) {
            _addManagedElementListeners(this, this.eApply, {
                click: () => {
                    this.setValidationErrors(this.onApply(this.draft));
                },
            });
            _addManagedElementListeners(this, this.eCancel, {
                click: () => this.onCancel(),
            });
        }
    }

    private onPickerButtonKeyDown(
        event: KeyboardEvent,
        type: ColumnSuggestion['type'],
        button: HTMLButtonElement
    ): void {
        if (this.autocompleteList || (event.key !== KeyCode.UP && event.key !== KeyCode.DOWN)) {
            return;
        }
        event.preventDefault();
        event.stopPropagation();
        this.openPicker(type, button);
    }

    private addFormListeners(): void {
        _addManagedElementListeners(this, this.getGui(), {
            keydown: (event: KeyboardEvent) => {
                if (event.target !== this.eExpression.getInputElement()) {
                    this.onSuggestionKeyDown(event);
                }
            },
            focusout: () =>
                window.setTimeout(() => {
                    if (this.getGui().contains(_getActiveDomElement(this.beans))) {
                        return;
                    }
                    this.hideSuggestions();
                }, 0),
        });
    }

    private setValidationErrors(errors: CalculatedColumnValidationErrors | null): void {
        if (!this.isAlive()) {
            return;
        }
        const expression = this.draft.calculatedExpression;
        const expressionErrors = errors?.calculatedExpression ?? null;
        const presentation = this.inspectExpression(expression, expressionErrors);
        const displayedExpressionErrors =
            expressionErrors ?? (presentation.diagnostic ? [presentation.diagnostic.message] : null);
        this.expressionEditor.refresh(expression, presentation);
        this.setFieldErrors(this.eTitle.getInputElement(), this.eTitleError, this.titleFeedback, errors?.headerName);
        this.setFieldErrors(this.eType.getFocusableElement(), this.eTypeError, this.typeFeedback, errors?.cellDataType);
        this.setFieldErrors(
            this.eExpression.getInputElement(),
            this.eExpressionError,
            this.expressionFeedback,
            displayedExpressionErrors
        );
        this.eTitle.getInputElement().setCustomValidity(errors?.headerName?.join('\n') ?? '');
        this.eExpression.getInputElement().setCustomValidity(displayedExpressionErrors?.join('\n') ?? '');
        this.eApply.disabled = !!(
            errors?.headerName?.length ||
            errors?.cellDataType?.length ||
            expressionErrors?.length
        );
    }

    private setFieldErrors(
        input: HTMLElement,
        description: HTMLElement,
        feedback: FieldFeedback,
        errors: string[] | null | undefined
    ): void {
        const invalid = !!errors?.length;
        const message = invalid ? errors.join('\n') : null;
        input.classList.toggle('invalid', invalid);
        _setAriaInvalid(input, invalid);
        if (message !== feedback.message) {
            description.textContent = message ?? '';
            feedback.message = message;
            _setAriaDescribedBy(input, message ? description.id : undefined);
        }
        if (message && !feedback.tooltip) {
            feedback.tooltip = this.createValidationTooltip(
                () => input,
                () => feedback.message
            );
        }
        feedback.tooltip?.setTooltipAndRefresh(message);
        if (message) {
            feedback.tooltip?.showTooltipOnFocus();
        }
        // suppress the browser's validation tooltip, including after the grid tooltip changes
        input.setAttribute('title', '');
    }

    private createValidationTooltip(
        getGui: () => HTMLElement,
        getMessage: () => string | null
    ): TooltipFeature | undefined {
        return this.createOptionalManagedBean(
            this.beans.tooltipSvc?.createTooltip({
                errorMessage: true,
                getGui,
                getTooltip: () => ({ value: getMessage() }),
                getLocation: () => 'calculatedColumnExpression',
                // the field's own error description already announces the message
                getTooltipAccessibleName: getMessage,
                shouldDisplayTooltip: () => !!getMessage(),
            })
        );
    }

    private updateDraft(partial: Partial<CalculatedColumnDraft>): void {
        this.draft = { ...this.draft, ...partial };
        const errors = this.onDraftChange ? this.onDraftChange(this.draft) : this.onValidate(this.draft);
        this.setValidationErrors(errors);
    }

    private rememberExpressionSelection(): void {
        const input = this.eExpression.getInputElement();
        const valueLength = input.value.length;
        const start = input.selectionStart ?? valueLength;
        const end = input.selectionEnd ?? start;
        this.expressionSelection = { start, end };
    }

    private refreshContextSuggestions(): void {
        const input = this.eExpression.getInputElement();
        const value = input.value;
        const caret = input.selectionStart ?? value.length;
        const reference = getDisplayReferenceToken(value, caret);

        if (reference) {
            this.showSuggestions('column', reference.prefix, reference, input, 'inline');
            return;
        }

        const functionToken = this.getFunctionToken(value, caret);
        if (functionToken) {
            this.showSuggestions(
                'function',
                functionToken.prefix,
                {
                    start: functionToken.start,
                    end: functionToken.end,
                },
                input,
                'inline'
            );
            return;
        }

        if (this.activeReplacement) {
            this.hideSuggestions();
        }
    }

    private openPicker(type: ColumnSuggestion['type'], button: HTMLButtonElement): void {
        this.rememberExpressionSelection();
        this.showSuggestions(type, '', this.expressionSelection, button, 'picker');
    }

    private getSuggestionsForType(type: ColumnSuggestion['type']): ColumnSuggestion[] {
        if (type === 'column') {
            return this.getColumnSuggestions();
        }
        if (type === 'function') {
            return this.getFunctionSuggestions();
        }
        return OPERATOR_SUGGESTIONS;
    }

    private showSuggestions(
        type: ColumnSuggestion['type'],
        search: string,
        replacement: { start: number; end: number } | null,
        source: HTMLElement,
        sourceType: SuggestionSourceType
    ): void {
        this.eType.hidePicker();

        const suggestions = this.getSuggestionsForType(type);
        const searchLower = search.toLocaleLowerCase();
        const hasMatch =
            !searchLower ||
            suggestions.some((suggestion) =>
                getSuggestionSearchValue(suggestion).toLocaleLowerCase().includes(searchLower)
            );
        if (!hasMatch) {
            this.hideSuggestions();
            return;
        }

        if (this.autocompleteList && this.suggestionType !== type) {
            this.closeSuggestionPopup();
        }
        this.activeReplacement = replacement;
        this.suggestionSource = source;
        this.suggestionSourceType = sourceType;
        this.openSuggestionPopup(type, suggestions);
        this.autocompleteList?.setSearch(search);
        this.refreshAriaForSuggestions();
        this.positionSuggestionPopup();
    }

    private refreshAriaForSuggestions(): void {
        if (!this.autocompleteList || !this.suggestionSource) {
            this.clearAriaForSuggestions();
            return;
        }

        const listId = this.autocompleteList.getListId();
        const expressionInputEl = this.eExpression.getInputElement();
        const isInline = this.suggestionSourceType === 'inline';
        const activeOptionId = this.autocompleteList.getActiveOptionId();
        const renderedActiveOptionId =
            activeOptionId && _getElementRootNode(expressionInputEl).getElementById(activeOptionId)
                ? activeOptionId
                : null;

        _setAriaControls(expressionInputEl, isInline ? listId : null);
        _setAriaActiveDescendant(expressionInputEl, isInline ? renderedActiveOptionId : null);

        for (const buttons of [this.eColumns, this.eFunctions, this.eOperators]) {
            const isButtonSource = this.suggestionSourceType === 'picker' && this.suggestionSource === buttons;
            _setAriaExpanded(buttons, isButtonSource);
            _setAriaControls(buttons, isButtonSource ? listId : null);
            _setAriaActiveDescendant(buttons, isButtonSource ? renderedActiveOptionId : null);
        }
    }

    private clearAriaForSuggestions(): void {
        const expressionInputEl = this.eExpression.getInputElement();
        _setAriaControls(expressionInputEl, null);
        _setAriaActiveDescendant(expressionInputEl, null);

        for (const buttons of [this.eColumns, this.eFunctions, this.eOperators]) {
            _setAriaExpanded(buttons, false);
            _setAriaControls(buttons, null);
            _setAriaActiveDescendant(buttons, null);
        }
    }

    private openSuggestionPopup(type: ColumnSuggestion['type'], suggestions: ColumnSuggestion[]): void {
        const popupSvc = this.beans.popupSvc;
        if (!popupSvc) {
            return;
        }

        if (this.autocompleteList) {
            return;
        }

        this.suggestionType = type;
        this.openSuggestions = suggestions;
        const list = this.createManagedBean(
            new AgAutocompleteList({
                autocompleteEntries: this.createAutocompleteEntries(suggestions),
                onConfirmed: () => this.confirmSelectedSuggestion(),
                autoSizeList: true,
                retainRoleWhenEmpty: true,
                maxVisibleItems: MAX_VISIBLE_SUGGESTIONS,
                onListHeightChanged: () => this.positionSuggestionPopup(),
                onActiveOptionChanged: () => this.refreshAriaForSuggestions(),
                rowComponentCreator:
                    type === 'column'
                        ? (entry, selected) => this.createColumnSuggestionRow(entry, selected)
                        : undefined,
            })
        );
        this.autocompleteList = list;
        this.hideSuggestionPopup = popupSvc.addPopup({
            eChild: list.getGui(),
            positionCallback: () => this.positionSuggestionPopup(),
            alwaysOnTop: true,
            ariaLabel: this.getLocaleTextFunc()('calculatedColumnSuggestions', 'Calculated Column Suggestions'),
        }).hideFunc;
        list.afterGuiAttached();
        if (type === 'column' && suggestions.length === 0) {
            this.showEmptyColumnsMessage(list);
        }
        this.refreshAriaForSuggestions();
    }

    private showEmptyColumnsMessage(list: AgAutocompleteList): void {
        const message = this.getLocaleTextFunc()('calculatedColumnNoEligibleColumns', 'No eligible columns found.');
        const placeholder = _createElement({ tag: 'div', cls: 'ag-calculated-column-empty-message' });
        placeholder.textContent = message;
        list.addCss('ag-calculated-column-empty-picker');
        list.getGui().appendChild(placeholder);
        list.addManagedListeners(placeholder, { mousedown: (event) => event.preventDefault() });
        this.beans.ariaAnnounce.announceValue(message, 'calculatedColumnNoEligibleColumns');
    }

    private createAutocompleteEntries(suggestions: ColumnSuggestion[]): AutocompleteEntry[] {
        const entries: AutocompleteEntry[] = [];
        for (let i = 0, len = suggestions.length; i < len; ++i) {
            const suggestion = suggestions[i];
            const entry: CalculatedColumnAutocompleteEntry = {
                key: `${i}`,
                displayValue: getSuggestionSearchValue(suggestion),
                suggestion,
            };
            entries.push(entry);
        }
        return entries;
    }

    private createColumnSuggestionRow(entry: AutocompleteEntry, selected: boolean): CalculatedColumnAutocompleteRow {
        const row = new CalculatedColumnAutocompleteRow();
        row.setState((entry as CalculatedColumnAutocompleteEntry).suggestion, selected);
        return row;
    }

    private positionSuggestionPopup(): void {
        const source = this.suggestionSource;
        const list = this.autocompleteList;
        const popupSvc = this.beans.popupSvc;
        if (!source || !list || !popupSvc) {
            return;
        }

        const listGui = list.getGui();
        const isPicker = this.suggestionSourceType === 'picker';
        listGui.classList.toggle(CSS_PICKER_SUGGESTION_LIST, isPicker);

        if (isPicker) {
            listGui.style.width = '';
            const formWidth = this.getGui().offsetWidth;
            if (formWidth > 0) {
                listGui.style.maxWidth = `${formWidth}px`;
            }
        } else {
            const editorWidth = this.eExpression.getInputElement().offsetWidth;
            if (editorWidth > 0) {
                listGui.style.width = `${editorWidth}px`;
            }
            listGui.style.maxWidth = '';
        }

        popupSvc.positionPopupByComponent({
            ePopup: listGui,
            type: 'calculatedColumnAutocomplete',
            eventSource: source,
            position: 'under',
            alignSide: this.gos.get('enableRtl') ? 'right' : 'left',
            keepWithinBounds: true,
        });
        // Keep the list above the (non-modal) dialog it was opened from.
        popupSvc.bringPopupToFront(listGui);
    }

    private confirmSelectedSuggestion(): void {
        const selected = this.autocompleteList?.getSelectedValue();
        const suggestion = selected ? this.openSuggestions[Number(selected.key)] : undefined;
        if (suggestion) {
            this.acceptSuggestion(suggestion);
        } else {
            this.hideSuggestions();
        }
    }

    private closeSuggestionPopup(): void {
        this.clearAriaForSuggestions();
        this.suggestionSource = null;
        this.suggestionType = null;
        this.suggestionSourceType = null;
        this.openSuggestions = [];
        this.hideSuggestionPopup?.();
        this.hideSuggestionPopup = undefined;
        if (this.autocompleteList) {
            this.destroyBean(this.autocompleteList);
            this.autocompleteList = null;
        }
    }

    private onExpressionKeyDown(event: KeyboardEvent): void {
        this.onSuggestionKeyDown(event);
    }

    private onSuggestionKeyDown(event: KeyboardEvent): void {
        const list = this.autocompleteList;
        if (!list) {
            return;
        }

        switch (event.key) {
            case KeyCode.ESCAPE:
                event.preventDefault();
                event.stopPropagation();
                this.hideSuggestions();
                return;
            case KeyCode.UP:
            case KeyCode.DOWN:
                // onNavigationKeyDown calls preventDefault; stop the dialog handling the same key.
                event.stopPropagation();
                list.onNavigationKeyDown(event, event.key);
                return;
            case KeyCode.TAB:
            case KeyCode.ENTER:
                event.preventDefault();
                event.stopPropagation();
                // Enter on an empty picker has nothing to confirm, so it stays open showing why
                if (event.key === KeyCode.TAB || this.openSuggestions.length !== 0) {
                    this.confirmSelectedSuggestion();
                }
                return;
        }
    }

    private onExpressionKeyUp(event: KeyboardEvent): void {
        switch (event.key) {
            case KeyCode.ESCAPE:
            case KeyCode.UP:
            case KeyCode.DOWN:
            case KeyCode.TAB:
            case KeyCode.ENTER:
                return;
        }

        this.refreshContextSuggestions();
    }

    private acceptSuggestion(suggestion: ColumnSuggestion): void {
        const input = this.eExpression.getInputElement();
        const value = input.value;
        const token = this.getSuggestionInsertText(suggestion);
        const replacement = this.activeReplacement ?? this.expressionSelection;
        const initialStart = replacement?.start ?? input.selectionStart ?? value.length;
        const initialEnd = replacement?.end ?? input.selectionEnd ?? initialStart;
        const { start, end } =
            suggestion.type === 'operator'
                ? getOperatorReplacementRange(value, initialStart, initialEnd, OPERATOR_REPLACEMENT_VALUES)
                : { start: initialStart, end: initialEnd };
        const nextValue = `${value.slice(0, start)}${token}${value.slice(end)}`;
        this.eExpression.setValue(nextValue);
        const nextCaret =
            suggestion.type === 'function' && token.endsWith('()') ? start + token.length - 1 : start + token.length;
        input.setSelectionRange(nextCaret, nextCaret);
        this.expressionSelection = { start: nextCaret, end: nextCaret };
        input.focus();
        this.hideSuggestions();
    }

    private getSuggestionInsertText(suggestion: ColumnSuggestion): string {
        switch (suggestion.type) {
            case 'column':
                return `[${suggestion.value}]`;
            case 'function':
                return `${suggestion.value}()`;
            case 'operator':
                return ` ${suggestion.value} `;
        }
    }

    private getFunctionToken(value: string, caret: number): { start: number; end: number; prefix: string } | null {
        if (isInsideStringLiteral(value, caret)) {
            return null;
        }

        let start = caret;
        while (start > 0 && /[A-Za-z0-9_.]/.test(value[start - 1])) {
            start--;
        }

        let end = caret;
        while (end < value.length && /[A-Za-z0-9_.]/.test(value[end])) {
            end++;
        }

        if (start === end || !/[A-Za-z_]/.test(value[start])) {
            return null;
        }

        const previousChar = this.getPreviousNonSpaceChar(value, start);
        if (previousChar != null && !'([,+-*/^&=<>'.includes(previousChar)) {
            return null;
        }

        return { start, end, prefix: value.slice(start, caret) };
    }

    private getPreviousNonSpaceChar(value: string, offset: number): string | null {
        for (let i = offset - 1; i >= 0; i--) {
            if (value[i] !== ' ') {
                return value[i];
            }
        }
        return null;
    }
}
