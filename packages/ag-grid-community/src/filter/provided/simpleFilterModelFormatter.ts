import { _translateTokens } from 'ag-stack';

import { BeanStub } from '../../context/beanStub';
import type { Column } from '../../interfaces/iColumn';
import { translateFilterOptionKey, translateForFilter } from '../filterLocaleText';
import type { ProvidedFilterModel } from './iProvidedFilter';
import type { FilterOptionKey, ICombinedSimpleModel, ISimpleFilterModel, ISimpleFilterParams } from './iSimpleFilter';
import type { OptionsFactory } from './optionsFactory';
import { _getCustomOptionDisplayName, _getCustomOptionNumberOfInputs } from './simpleFilterUtils';

export const SCALAR_FILTER_TYPE_KEYS = {
    equals: 'Equals',
    notEqual: 'NotEqual',
    greaterThan: 'GreaterThan',
    greaterThanOrEqual: 'GreaterThanOrEqual',
    lessThan: 'LessThan',
    lessThanOrEqual: 'LessThanOrEqual',
    inRange: 'InRange',
} as const;

export const TEXT_FILTER_TYPE_KEYS = {
    contains: 'Contains',
    notContains: 'NotContains',
    equals: 'TextEquals',
    notEqual: 'TextNotEqual',
    startsWith: 'StartsWith',
    endsWith: 'EndsWith',
    inRange: 'InRange',
} as const;

type FilterTypeKeys = typeof SCALAR_FILTER_TYPE_KEYS | typeof TEXT_FILTER_TYPE_KEYS;

/** Symbol operators read before their value in every language, so they need no whole-phrase key of their own. */
const SYMBOL_OPERATOR_SUFFIXES: ReadonlySet<string> = new Set([
    'Equals',
    'NotEqual',
    'GreaterThan',
    'GreaterThanOrEqual',
    'LessThan',
    'LessThanOrEqual',
]);

export abstract class SimpleFilterModelFormatter<
    TFilterParams extends ISimpleFilterParams,
    TKeys extends FilterTypeKeys = FilterTypeKeys,
    TValue = any,
> extends BeanStub {
    protected abstract readonly filterTypeKeys: TKeys;

    constructor(
        private optionsFactory: OptionsFactory,
        protected filterParams: TFilterParams,
        /** Named so a `numberFormatter` shared across columns can tell which one it is rendering. */
        protected readonly column: Column
    ) {
        super();
    }

    /** Read per call, so a `colDef` refresh that replaces the formatter reaches the summary. */
    protected getValueFormatter(): ((value: TValue | null) => string | null) | undefined {
        return undefined;
    }

    // used by:
    // 1) NumberFloatingFilter & TextFloatingFilter: Always, for both when editable and read only.
    // 2) DateFloatingFilter: Only when read only (as we show text rather than a date picker when read only)
    public getModelAsString(model: ISimpleFilterModel | null, source?: 'floating' | 'filterToolPanel'): string | null {
        const translate = this.getLocaleTextFunc();
        const forToolPanel = source === 'filterToolPanel';
        if (!model) {
            return forToolPanel ? translateForFilter(this, 'filterSummaryInactive') : null;
        }
        const isCombined = (model as any).operator != null;
        if (isCombined) {
            const combinedModel = model as ICombinedSimpleModel<ISimpleFilterModel>;
            const conditions = combinedModel.conditions ?? [];
            const customOptions = conditions.map((condition) => this.getModelAsString(condition, source));
            const joinOperatorTranslateKey = combinedModel.operator === 'AND' ? 'andCondition' : 'orCondition';
            const operator = translateForFilter(this, joinOperatorTranslateKey);
            let summary = customOptions[0] ?? '';
            for (let i = 1, len = customOptions.length; i < len; ++i) {
                summary = _translateTokens(translate, 'filterSummaryJoin', '${left} ${operator} ${right}', {
                    left: summary,
                    operator,
                    right: customOptions[i] ?? '',
                });
            }
            return summary;
        } else if (model.type === 'blank' || model.type === 'notBlank') {
            return forToolPanel
                ? translateForFilter(this, model.type === 'blank' ? 'filterSummaryBlank' : 'filterSummaryNotBlank')
                : translateFilterOptionKey(this, model.type);
        } else {
            const condition = model;
            const customOption = this.optionsFactory.getCustomOption(condition.type);

            // For custom filter options we display the Name of the filter instead
            // of displaying the `from` value, as it wouldn't be relevant
            const numberOfInputs = customOption ? _getCustomOptionNumberOfInputs(customOption) : undefined;
            if (customOption && numberOfInputs === 0) {
                return _getCustomOptionDisplayName(customOption, translate);
            }
            return this.conditionToString(
                condition,
                forToolPanel,
                condition.type === 'inRange' || numberOfInputs === 2,
                customOption?.displayKey,
                customOption?.displayName
            );
        }
    }

    // creates text equivalent of FilterModel. if it's a combined model, this takes just one condition.
    protected abstract conditionToString(
        condition: ProvidedFilterModel,
        forToolPanel: boolean,
        isRange: boolean,
        customDisplayKey: string | undefined,
        customDisplayName: string | undefined
    ): string;

    public updateParams(params: { optionsFactory: OptionsFactory; filterParams: TFilterParams }) {
        const { optionsFactory, filterParams } = params;
        this.optionsFactory = optionsFactory;
        this.filterParams = filterParams;
    }

    protected conditionForToolPanel(
        type: FilterOptionKey | null | undefined,
        isRange: boolean,
        getFilter: () => string,
        getFilterTo: () => string,
        customDisplayKey: string | undefined,
        customDisplayName: string | undefined
    ): string | null {
        const translate = this.getLocaleTextFunc();
        if (customDisplayKey && customDisplayName) {
            const value = isRange ? this.formatRangeValues(getFilter(), getFilterTo()) : getFilter();
            return this.formatCondition(translate(customDisplayKey, customDisplayName), value);
        }
        const suffix = this.filterTypeKeys[type as keyof FilterTypeKeys];
        if (!suffix) {
            return null;
        }
        const operator = translateForFilter(this, `filterSummary${suffix}`);
        if (SYMBOL_OPERATOR_SUFFIXES.has(suffix)) {
            return this.formatCondition(operator, getFilter());
        }
        // The default is built from the operator word, so a locale written before the per-operator keys keeps working.
        const conditionKey = `filterSummary${suffix}Condition`;
        if (isRange) {
            const defaultTemplate = this.formatCondition(operator, this.formatRangeValues('${from}', '${to}'));
            return _translateTokens(translate, conditionKey, defaultTemplate, { from: getFilter(), to: getFilterTo() });
        }
        return _translateTokens(translate, conditionKey, this.formatCondition(operator, '${value}'), {
            value: getFilter(),
        });
    }

    private formatCondition(operator: string, value: string): string {
        return _translateTokens(this.getLocaleTextFunc(), 'filterSummaryCondition', '${operator} ${value}', {
            operator,
            value,
        });
    }

    private formatRangeValues(from: string, to: string): string {
        return translateForFilter(this, 'filterSummaryInRangeValues', { from, to });
    }

    /** The read-only floating filter text for a range condition. */
    protected formatFloatingRange(from: string, to: string): string {
        return _translateTokens(this.getLocaleTextFunc(), 'filterSummaryFloatingRange', '${from}-${to}', { from, to });
    }

    protected formatValue(value?: TValue | null): string {
        const valueFormatter = this.getValueFormatter();
        return valueFormatter ? (valueFormatter(value ?? null) ?? '') : String(value);
    }
}
