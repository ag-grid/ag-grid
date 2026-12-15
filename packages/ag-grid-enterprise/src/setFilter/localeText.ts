export const DEFAULT_LOCALE_TEXT = {
    loadingOoo: 'Loading...',
    blanks: '(Blanks)',
    searchOoo: 'Search...',
    selectAll: '(Select All)',
    selectAllSearchResults: '(Select All Search Results)',
    addCurrentSelectionToFilter: 'Add current selection to filter',
    ariaSearchFilterValues: 'Search filter values',
    ariaFilterList: 'Filter List',
    ariaNotInCurrentData: 'not in current data',
    filterSummaryListInactive: 'is (All)',
    filterSummaryListSeparator: ', ',
    filterSummaryListShort: (variableValues: string[]) => `is (${variableValues[0]})`,
    filterSummaryListLong: 'is (${values}) and ${count} more',
    filterSummaryFloatingListSeparator: ',',
    filterSummaryFloatingList: '(${count}) ${values}',
} as const;

export type SetFilterLocaleTextKey = keyof typeof DEFAULT_LOCALE_TEXT;
