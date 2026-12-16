import type {
    AdvancedFilterModel,
    BeanCollection,
    ColumnModel,
    DataTypeService,
    FilterChangedEventSourceType,
    FilterManager,
    FilterValueService,
    IAdvancedFilterService,
    IRowNode,
    NamedBean,
    ValueService,
    _GridOptionReactions,
    _ReactionSlot,
} from 'ag-grid-community';
import {
    BeanStub,
    _getServerSideRowModel,
    _isClientSideRowModel,
    _isServerSideRowModel,
    _isTimezoneConversionEnabled,
} from 'ag-grid-community';

import { AdvancedFilterCtrl } from './advancedFilterCtrl';
import type { AdvancedFilterExpressionService } from './advancedFilterExpressionService';
import type { AutocompleteEntry } from './autocomplete/autocompleteParams';
import { FilterExpressionParser } from './filterExpressionParser';
import { OPERAND_KEYS } from './filterExpressionUtils';
import type {
    ExpressionProxy,
    FilterExpressionFunction,
    FilterExpressionFunctionParams,
} from './filterExpressionUtils';
import type { AdvancedFilterSetService } from './set/advancedFilterSetService';

/** The reaction of {@link AdvancedFilterService.applyOptions}. */
const ADVANCED_FILTER_OPTION_REACTIONS = { enabled: ['enableAdvancedFilter'] } satisfies _GridOptionReactions;

export class AdvancedFilterService extends BeanStub implements NamedBean, IAdvancedFilterService {
    beanName = 'advancedFilter' as const;

    private valueSvc: ValueService;
    private colModel: ColumnModel;
    private dataTypeSvc?: DataTypeService;
    private advFilterExpSvc: AdvancedFilterExpressionService;
    private advFilterSetSvc: AdvancedFilterSetService;
    private filterValueSvc: FilterValueService;
    private filterManager?: FilterManager;

    public optionReactions: _ReactionSlot<typeof ADVANCED_FILTER_OPTION_REACTIONS>;

    public wireBeans(beans: BeanCollection): void {
        this.optionReactions = beans.syncSvc.reactions.add(ADVANCED_FILTER_OPTION_REACTIONS);
        this.valueSvc = beans.valueSvc;
        this.colModel = beans.colModel;
        this.dataTypeSvc = beans.dataTypeSvc;
        this.advFilterExpSvc = beans.advFilterExpSvc as AdvancedFilterExpressionService;
        this.advFilterSetSvc = beans.advFilterSetSvc as AdvancedFilterSetService;
        this.filterValueSvc = beans.filterValueSvc!;
        this.filterManager = beans.filterManager;
    }

    private enabled: boolean;
    private ctrl: AdvancedFilterCtrl;

    private expressionProxy: ExpressionProxy;
    private appliedExpression: string | null = null;
    /** The applied text, kept while a change to the columns suspends it and forgotten when the feature is off. */
    private requestedExpression: string | null = null;
    /** Whether the text shown was applied or confirmed, so a change to the columns may apply it once it can. */
    private expressionConfirmed = false;
    /**
     * The model the applied expression resolved to, held alongside the function built from it rather than
     * re-derived on every read: a Set Filter value whose text stops resolving falls back to that text as
     * its key, so re-deriving would report a key the applied filter is not using.
     */
    private appliedModel: AdvancedFilterModel | null = null;
    private appliedBuilderModel: AdvancedFilterModel | null = null;
    /** Gates the re-render: without it, every data change would rebuild each column's values to re-read them. */
    private appliedTextUnresolved = false;
    /** The value displayed in the input, which may be invalid */
    private expression: string | null = null;
    /** Models set through the API before cell data types are inferred, which parsing them needs, in call order. */
    private pendingModels: { model: AdvancedFilterModel | null; source: FilterChangedEventSourceType }[] = [];
    private expressionFunction: FilterExpressionFunction | null;
    private expressionParams: FilterExpressionFunctionParams | null;

    public postConstruct(): void {
        this.applyEnabledOption(true);

        this.ctrl = this.createManagedBean(new AdvancedFilterCtrl(this.enabled));

        this.expressionProxy = {
            getValue: (colId, node) => {
                const column = this.colModel.getNonPivotColById(colId);
                return column ? this.filterValueSvc.getValue(column, node) : undefined;
            },
        };

        this.addManagedListeners(this.advFilterSetSvc, {
            valuesChanged: () => this.refreshAppliedExpressionText(),
        });
        const selectableFilter = this.beans.selectableFilter;
        if (selectableFilter) {
            // the column's filter is read through the choice, so its caches go, then the value lists, which can
            // rewrite the text, then the parse; the same expression can match other rows, so they are filtered again
            this.addManagedListeners(selectableFilter, {
                selectedFilterChanged: () => {
                    this.advFilterExpSvc.resetColumnCaches();
                    this.advFilterSetSvc.refreshColumns();
                    if (this.updateValidity() || this.isFilterPresent()) {
                        this.filterManager?.onFilterChanged({ source: 'advancedFilter' });
                    }
                },
            });
        }
    }

    public onDataTypesInferred(): void {
        const pendingModels = this.pendingModels;
        this.pendingModels = [];
        for (let i = 0, len = pendingModels.length; i < len; ++i) {
            const { model, source } = pendingModels[i];
            // each queued model is a call the app made, so one a later call supersedes still warns
            this.checkModelColumns(model);
            this.applyModel(model);
            this.filterManager?.onFilterChanged({ source });
        }
        // Until data types are inferred, columns default to text, so a number/date expression built while
        // waiting for row data parses as invalid - re-parse it once real types are known.
        this.revalidateAndApply();
        this.advFilterSetSvc.onDataTypesInferred();
    }

    private revalidateAndApply(): void {
        if (this.updateValidity()) {
            this.filterManager?.onFilterChanged({ source: 'advancedFilter' });
        }
    }

    public isEnabled(): boolean {
        return this.enabled;
    }

    public isFilterPresent(): boolean {
        return !!this.expressionFunction;
    }

    public doesFilterPass(node: IRowNode): boolean {
        return this.expressionFunction!(this.expressionProxy, node, this.expressionParams!);
    }

    public getModel(): AdvancedFilterModel | null {
        return cloneModel(this.appliedModel);
    }

    public getLatestModel(): AdvancedFilterModel | null {
        const pendingModel = this.pendingModels.at(-1);
        return cloneModel(pendingModel ? pendingModel.model : this.appliedModel);
    }

    /**
     * As `getModel`, but with operands in the form the builder should edit rather than canonical model
     * form, so a value typed in a syntax the model cannot reproduce survives the round-trip. The builder
     * edits what it is given in place, so it must be its own copy.
     */
    public getBuilderModel(): AdvancedFilterModel | null {
        return cloneModel(this.appliedBuilderModel);
    }

    /** The expression text a model is written as. */
    private modelToExpression(model: AdvancedFilterModel, isFirstParent?: boolean): string | null {
        if (model.filterType === 'join') {
            const operator = this.advFilterExpSvc.parseJoinOperator(model);
            const expression = model.conditions
                .map((condition) => this.modelToExpression(condition))
                // A join with no conditions of its own writes nothing, which would join as a stray operator.
                .filter((condition) => condition != null && condition !== '')
                .join(` ${operator} `);
            return isFirstParent || model.conditions.length <= 1 ? expression : `(${expression})`;
        }
        return this.advFilterExpSvc.parseColumnFilterModel(model);
    }

    /** The expression a model is written as, recording whether any set value had to fall back to its key. */
    private writeExpression(model: AdvancedFilterModel | null): string | null {
        const advFilterExpSvc = this.advFilterExpSvc;
        advFilterExpSvc.wroteUnresolvedSetValue = false;
        const expression = model ? this.modelToExpression(model, true) : null;
        this.appliedTextUnresolved = advFilterExpSvc.wroteUnresolvedSetValue;
        return expression;
    }

    /**
     * A set value written before its column's values loaded falls back to its stored key, so the text can
     * name it in a form the list never offers. The model is what the filter matches on, so re-render it.
     */
    private refreshAppliedExpressionText(): void {
        // Only text that fell back can be stale. Every other case leaves here without touching the
        // values, which would otherwise be rebuilt eagerly on each data change just to be re-read.
        if (!this.appliedTextUnresolved) {
            return;
        }
        const appliedModel = this.appliedModel;
        // Text the author has not applied yet is theirs, so it is never overwritten.
        if (!appliedModel || this.expression !== this.appliedExpression) {
            return;
        }
        const expression = this.writeExpression(appliedModel);
        if (expression !== this.expression) {
            this.expression = expression;
            this.appliedExpression = expression;
            this.requestedExpression = expression;
        }
        // Refreshed even where the text is unchanged: a value that now resolves clears the fault it reported,
        // and a blank is written the same way whether or not it resolved.
        this.ctrl.refreshComp();
    }

    public setModelOrDefer(model: AdvancedFilterModel | null, source: FilterChangedEventSourceType): void {
        if (this.dataTypeSvc?.isPendingInference) {
            this.pendingModels.push({ model: cloneModel(model), source });
            return;
        }
        this.checkModelColumns(model);
        this.setModel(model);
        this.filterManager?.onFilterChanged({ source });
    }

    private checkModelColumns(model: AdvancedFilterModel | null): void {
        this.beans.validation?.checkAdvancedFilterModel(model, (colId) =>
            this.advFilterExpSvc.getColumnAutocompleteEntries().some(({ key }) => key === colId)
        );
    }

    public setModel(model: AdvancedFilterModel | null): void {
        this.pendingModels.length = 0;
        this.applyModel(model);
    }

    /** Puts the applied expression back in the input, keeping any model held for data types. */
    public restoreAppliedExpression(): void {
        this.applyModel(this.appliedModel);
    }

    private applyModel(model: AdvancedFilterModel | null): void {
        const expression = this.writeExpression(model);
        const unresolved = this.appliedTextUnresolved;

        this.setExpressionDisplayValue(expression);
        this.applyText();
        this.keepModelInstants(model);
        // Applying clears the flag, since text normally comes from the input; here it came from `model`.
        this.appliedTextUnresolved = unresolved;
        this.ctrl.refreshComp();
        this.ctrl.refreshBuilderComp();
    }

    public getExpressionDisplayValue(): string | null {
        return this.expression;
    }

    public setExpressionDisplayValue(expression: string | null): void {
        if (expression !== this.expression) {
            this.expressionConfirmed = false;
        }
        this.expression = expression;
    }

    public submitExpression(): void {
        this.pendingModels.length = 0;
        this.expressionConfirmed = true;
    }

    public isCurrentExpressionApplied(): boolean {
        return this.appliedExpression === this.expression;
    }

    public createExpressionParser(expression: string | null): FilterExpressionParser | null {
        if (!expression) {
            return null;
        }

        return new FilterExpressionParser({
            expression,
            colModel: this.colModel,
            dataTypeSvc: this.dataTypeSvc,
            valueSvc: this.valueSvc,
            advFilterExpSvc: this.advFilterExpSvc,
            advFilterSetSvc: this.advFilterSetSvc,
        });
    }

    public getDefaultExpression(updateEntry: AutocompleteEntry): {
        updatedValue: string;
        updatedPosition: number;
    } {
        const updatedValue = this.advFilterExpSvc.getColumnValue(updateEntry) + ' ';
        return {
            updatedValue,
            updatedPosition: updatedValue.length,
        };
    }

    public isHeaderActive(): boolean {
        return !this.gos.get('advancedFilterParent');
    }

    public getCtrl(): AdvancedFilterCtrl {
        return this.ctrl;
    }

    public applyOptions(): void {
        this.applyEnabledOption(false);
    }

    private applyEnabledOption(silent: boolean): void {
        const previousValue = this.enabled;
        const gos = this.gos;
        const enabled = gos.get('enableAdvancedFilter');
        const isValidRowModel = _isClientSideRowModel(gos) || _isServerSideRowModel(gos);
        if (enabled && !isValidRowModel) {
            this.warn(123);
        }
        const isEnabled = enabled && isValidRowModel;
        this.enabled = isEnabled;
        if (!isEnabled) {
            this.expressionConfirmed = false;
            this.requestedExpression = null;
            this.pendingModels.length = 0;
        }
        if (!silent && isEnabled !== previousValue) {
            this.onEnabledChanged(isEnabled);
        }
    }

    /** Tells each reader of the enabled state, the filters first, then the header, then the rows below it. */
    private onEnabledChanged(enabled: boolean): void {
        const beans = this.beans;
        this.filterManager?.onAdvFilterEnabledChanged(enabled);
        beans.setFilterSvc?.createPreservingFilters();
        this.ctrl.onEnabledChanged(enabled);
        this.advFilterSetSvc.onEnabledChanged(enabled);
        _getServerSideRowModel(beans)?.onAdvancedFilterEnabledChanged();
        // the header row shown or hidden moves each row's aria index
        beans.rowRenderer.updateRowIndexes();
    }

    public applyExpression(): void {
        this.pendingModels.length = 0;
        this.applyText();
    }

    private applyText(): void {
        const expression = this.expression;
        this.expressionConfirmed = true;
        this.applyExpressionFromParser(this.parseExpression(expression), expression);
        this.requestedExpression = this.appliedExpression;
    }

    private parseExpression(expression: string | null): FilterExpressionParser | null {
        const expressionParser = this.createExpressionParser(expression);
        expressionParser?.parseExpression();
        return expressionParser;
    }

    public getAppliedExpressionDisplayValue(): string | null {
        return this.appliedExpression;
    }

    private applyExpressionFromParser(
        expressionParser: FilterExpressionParser | null,
        expression: string | null
    ): void {
        // The text being applied is the author's own, so nothing about it is ours to re-render.
        this.appliedTextUnresolved = false;
        if (!expressionParser?.isValid()) {
            this.expressionFunction = null;
            this.expressionParams = null;
            this.appliedExpression = null;
            this.appliedModel = null;
            this.appliedBuilderModel = null;
            return;
        }

        const { expressionFunction, params } = expressionParser.getFunction();

        this.expressionFunction = expressionFunction;
        this.expressionParams = params;
        this.appliedExpression = expression;
        // Taken from the same parse as the function, so the model always names what the filter matches on.
        this.appliedModel = expressionParser.getModel();
        this.appliedBuilderModel = expressionParser.getModel(true);
    }

    /** Reads the applied expression again under the columns' current configuration; returns whether it changed. */
    public updateValidity(): boolean {
        if (!this.enabled) {
            return false;
        }
        this.advFilterExpSvc.resetColumnCaches();
        const wasApplied = this.appliedExpression;
        const wasPresent = !!this.expressionFunction;
        const shown = this.expression;
        const pendingParser = this.expressionConfirmed && shown !== wasApplied ? this.parseExpression(shown) : null;
        if (pendingParser?.isValid() && !pendingParser.getValidationMessage()) {
            this.applyExpressionFromParser(pendingParser, shown);
            this.requestedExpression = shown;
        } else {
            const applied = this.requestedExpression;
            const appliedParser = this.parseExpression(applied);
            // Valid and still reporting a fault is the advisory case: an unresolved value reads back as the
            // text it was written as, so re-applying would rebuild the filter from that instead of its key.
            if (appliedParser?.isValid() && appliedParser.getValidationMessage()) {
                this.reapplyKeepingSetValues(appliedParser);
            } else {
                this.applyExpressionFromParser(appliedParser, applied);
            }
        }
        const ctrl = this.ctrl;
        ctrl.refreshComp();
        ctrl.refreshBuilderComp();
        return this.appliedExpression !== wasApplied || !!this.expressionFunction !== wasPresent;
    }

    /**
     * With `enableTimezoneConversion`, evaluates each `dateTime` and `dateTimeString` operand of `model` as the instant it names, which its
     * local text cannot spell in the hour a DST change repeats. The applied text and `getAdvancedFilterModel` stay
     * local, so a get→set or getState→setState round trip, editing the text or a column change reads the first of
     * the two.
     */
    private keepModelInstants(model: AdvancedFilterModel | null): void {
        const operands = this.expressionParams?.operands;
        if (!model || !operands || !_isTimezoneConversionEnabled(this.gos)) {
            return;
        }
        const instants: (Date | null)[] = [];
        this.collectModelInstants(model, instants);
        // the parse added one operand per value, in model order; any other shape keeps the parse
        if (instants.length !== operands.length) {
            return;
        }
        for (let i = 0; i < instants.length; ++i) {
            const instant = instants[i];
            if (instant && operands[i] instanceof Date) {
                operands[i] = instant;
            }
        }
    }

    /** One entry per operand the parse of `model` adds: the instant of a datetime value, else `null`. */
    private collectModelInstants(model: AdvancedFilterModel, instants: (Date | null)[]): void {
        if (model.filterType === 'join') {
            for (const condition of model.conditions) {
                this.collectModelInstants(condition, instants);
            }
            return;
        }
        // a set condition adds one operand, the row test its values resolve to
        if (model.filterType === 'set') {
            instants.push(null);
            return;
        }
        const { filterType } = model;
        for (const key of OPERAND_KEYS) {
            const value = (model as Partial<Record<(typeof OPERAND_KEYS)[number], string | number>>)[key];
            if (value != null) {
                instants.push(
                    filterType === 'dateTime' || filterType === 'dateTimeString'
                        ? this.advFilterExpSvc.parseModelDate(value, filterType)
                        : null
                );
            }
        }
    }

    /**
     * Re-reads the applied text under the current columns, keeping each set condition's applied values, which its
     * text cannot spell; a parse of another shape or other operands keeps everything as the applied model names it.
     */
    private reapplyKeepingSetValues(parser: FilterExpressionParser): void {
        const applied = this.expressionParams;
        if (!applied) {
            return;
        }
        const { expressionFunction, params } = parser.getFunction();
        const operands = params.operands;
        const appliedOperands = applied.operands;
        const len = operands.length;
        if (len !== appliedOperands.length) {
            return;
        }
        // only a set condition's operand is a function: the row test its keys resolved to
        for (let i = 0; i < len; ++i) {
            const appliedOperand = appliedOperands[i];
            const operand = operands[i];
            if (typeof appliedOperand === 'function' && typeof operand === 'function') {
                operands[i] = appliedOperand;
            } else if (!isSameOperand(appliedOperand, operand)) {
                return;
            }
        }
        this.expressionFunction = expressionFunction;
        this.expressionParams = params;
    }
}

/** A date operand is parsed into a new instance each time, so it compares by time. */
const isSameOperand = (a: unknown, b: unknown): boolean =>
    a === b || (a instanceof Date && b instanceof Date && a.getTime() === b.getTime());

/** The applied model is held rather than re-parsed per read, so a reader must not get the live instance. */
const cloneModel = (model: AdvancedFilterModel | null): AdvancedFilterModel | null => {
    if (!model) {
        return null;
    }
    if (model.filterType === 'join') {
        const conditions = model.conditions;
        const len = conditions.length;
        const cloned: AdvancedFilterModel[] = new Array(len);
        for (let i = 0; i < len; ++i) {
            cloned[i] = cloneModel(conditions[i])!;
        }
        return { ...model, conditions: cloned };
    }
    return model.filterType === 'set' ? { ...model, values: model.values?.slice() } : { ...model };
};
