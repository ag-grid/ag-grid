import type { AgPickerFieldParams } from './agPickerFieldParams';

/** @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export interface AgRichSelectBaseParams<
    TComponentSelectorType extends string,
    TValue = any,
> extends AgPickerFieldParams<TComponentSelectorType> {
    /** The current value(s) of the picker. May be `null` or `undefined` — for example when no value has been
     *  selected; consumers must handle this. */
    value?: TValue[] | TValue | null;
    valueList?: TValue[];
    onSearch?: (search?: string) => void;

    cellRowHeight?: number;
    searchDebounceDelay?: number;

    allowTyping?: boolean;
    filterList?: boolean;
    searchType?: 'match' | 'matchAny' | 'fuzzy';
    highlightMatch?: boolean;
    multiSelect?: boolean;
    suppressDeselectAll?: boolean;
    suppressMultiSelectPillRenderer?: boolean;
    /** Show a tick on the selected list item, reserving space for it on every item. For pickers that hold a value. */
    selectedTick: boolean;

    placeholder?: string;
    initialInputValue?: string;
    searchIcon?: boolean;

    valueFormatter?: (value: TValue[] | TValue | null | undefined) => string;
    searchStringCreator?: (values: TValue[]) => string[];
    allowNoResultsCopy?: boolean;
}

/** @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export interface AgRichSelectParams<TComponentSelectorType extends string, TValue = any> extends AgRichSelectBaseParams<
    TComponentSelectorType,
    TValue
> {
    maxPickerHeight: number | string;
    /** CSS `background` value for the multi-select pills. */
    pillBackgroundColor: string;
    /** CSS `border` value for the multi-select pills. */
    pillBorder: string;
}
