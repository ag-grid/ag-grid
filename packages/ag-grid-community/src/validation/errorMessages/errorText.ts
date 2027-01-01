import { _fuzzySuggestions, _staticCssGridFile } from 'ag-stack';

import type { DynamicBeanName, UserComponentName } from '../../context/context';
import type { Column } from '../../interfaces/iColumn';
import type {
    CommunityModuleName,
    EnterpriseModuleName,
    ModuleName,
    ValidationModuleName,
} from '../../interfaces/iModule';
import type { RowModelType } from '../../interfaces/iRowModel';
import type { RowPinnedType } from '../../interfaces/iRowNode';
import { ENTERPRISE_MODULE_NAMES } from '../enterpriseModuleNames';
import { getErrorLink, getValidationDocLink, toStringWithNullUndefined } from '../logging';
import { resolveModuleNames } from '../resolvableModuleNames';
import { USER_COMP_MODULES } from '../rules/userCompValidations';

/** Placeholder for an error id retired in AG Grid 37. The id is kept so `suppress` lists naming it still type-check. */
const retiredErrorMessage = () =>
    `This error id was retired in AG Grid 37. See ${getValidationDocLink()}/upgrading-to-ag-grid-37/ for the upgrade guide.` as const;

/** Formats a code snippet showing how to register modules — via AgGridProvider for React, or ModuleRegistry otherwise. */
const moduleRegistrationSnippet = (
    imports: { name: string; source: string }[],
    moduleList: string,
    usesAgGridProvider?: boolean
): string => {
    // eslint-disable-next-line no-restricted-properties
    const importStrings = Object.entries(
        imports.reduce(
            (mapping, { name, source }) => ({
                ...mapping,
                [source]: (mapping[source] || []).concat(name),
            }),
            {} as Record<string, string[]>
        )
    ).map(([source, names]) => `import { ${names.join(', ')} } from '${source}';`);

    if (usesAgGridProvider) {
        const allImports = ["import { AgGridProvider, AgGridReact } from 'ag-grid-react';", ...importStrings];
        return `${allImports.join(' \n')}

const modules = [ ${moduleList} ];

function App() {
    return (
        <AgGridProvider modules={modules}>
            <AgGridReact /* ... props */ />
        </AgGridProvider>
    );
}`;
    }

    return `${importStrings.join(' \n')}

ModuleRegistry.registerModules([ ${moduleList} ]);`;
};

const moduleImportMsg = (moduleNames: ModuleName[], usesAgGridProvider?: boolean) => {
    const imports = moduleNames.map((moduleName) => ({
        name: convertToUserModuleName(moduleName),
        source: ENTERPRISE_MODULE_NAMES[moduleName as EnterpriseModuleName]
            ? 'ag-grid-enterprise'
            : 'ag-grid-community',
    }));

    const includeCharts = moduleNames.some((m) => m === 'IntegratedCharts' || m === 'Sparklines');
    if (includeCharts) {
        imports.push({ name: 'AgChartsEnterpriseModule', source: 'ag-charts-enterprise' });
    }

    const moduleList = moduleNames.map((m) => convertToUserModuleName(m, true)).join(', ');

    if (!usesAgGridProvider) {
        imports.unshift({ name: 'ModuleRegistry', source: 'ag-grid-community' });
    }
    return `${moduleRegistrationSnippet(imports, moduleList, usesAgGridProvider)}

For more info see: ${getValidationDocLink()}/modules/`;
};

const legacyFilterMigrationLink = () => `${getValidationDocLink()}/enable-filter-handlers-migration/`;

const legacyFilterModeAdvice = () =>
    `Legacy filter mode will stop being the default in a future version, when \`enableFilterHandlers\` will default to \`true\`. Migrate to filter handlers: ${legacyFilterMigrationLink()} . Or, to keep legacy filter mode for now, set \`enableFilterHandlers: false\`.`;

function convertToUserModuleName(moduleName: ModuleName, inModuleRegistration = false) {
    if (inModuleRegistration && (moduleName === 'IntegratedCharts' || moduleName === 'Sparklines')) {
        return `${moduleName}Module.with(AgChartsEnterpriseModule)`;
    }

    return `${moduleName}Module`;
}

function umdMissingModule(
    reasonOrId: string | keyof MissingModuleErrors,
    moduleNames: (CommunityModuleName | EnterpriseModuleName)[]
) {
    const chartModules = moduleNames.filter((m) => m === 'IntegratedCharts' || m === 'Sparklines');

    let message = '';

    const agChartsDynamic = (globalThis as any)?.agCharts;

    if (!agChartsDynamic && chartModules.length > 0) {
        message = `Unable to use ${reasonOrId} as either the \`ag-charts-community\` or \`ag-charts-enterprise\` script needs to be included alongside \`ag-grid-enterprise\`.\n`;
    } else if (moduleNames.some((m) => ENTERPRISE_MODULE_NAMES[m as EnterpriseModuleName])) {
        message =
            message +
            `Unable to use ${reasonOrId} as that requires the \`ag-grid-enterprise\` script to be included.\n`;
    }
    return message;
}

/**
 * A single missing-module report: what could not be used, and the module(s) that would enable it.
 * @knipIgnore Surfaces through the exported `AG_GRID_ERRORS[200]` params type.
 */
export interface MissingModuleReport {
    reasonOrId: string | keyof MissingModuleErrors;
    moduleName: ValidationModuleName | ValidationModuleName[];
    additionalText?: string;
}

/**
 * Decodes a report that may have arrived JSON-encoded via the error-page URL (see `combineMissingModuleParams`);
 * passes an in-memory report through unchanged. Returns `undefined` for a malformed string so one bad entry is
 * skipped rather than discarding the whole batch.
 */
function decodeReport(report: MissingModuleReport | string): MissingModuleReport | undefined {
    if (typeof report !== 'string') {
        return report;
    }
    try {
        // Known shape encoded by our own code; the try/catch guards against a corrupted URL param.
        return JSON.parse(report) as MissingModuleReport;
    } catch {
        return undefined;
    }
}

/** The per-report "Unable to use X as module Y is not registered" line, shared by the single and batched forms. */
const explainMissingModule = (
    reason: string,
    resolvedModuleNames: (CommunityModuleName | EnterpriseModuleName)[],
    gridScoped: boolean,
    gridId: string
): string => {
    const chartModules = resolvedModuleNames.filter((m) => m === 'IntegratedCharts' || m === 'Sparklines');
    const moduleNames = chartModules.map((m) => convertToUserModuleName(m)).join();
    const chartImportRequired =
        chartModules.length > 0
            ? `${moduleNames} must be initialised with an AG Charts module. One of \`AgChartsCommunityModule\` / \`AgChartsEnterpriseModule\`.`
            : '';

    const moduleList =
        resolvedModuleNames.length > 1
            ? 'one of ' + resolvedModuleNames.map((m) => `\`${convertToUserModuleName(m)}\``).join(', ')
            : `\`${convertToUserModuleName(resolvedModuleNames[0])}\``;

    return `Unable to use ${reason} as ${moduleList} is not registered${gridScoped ? ' for gridId: ' + gridId : ''}. ${chartImportRequired}`.trim();
};

const missingModule = ({
    reasonOrId,
    moduleName,
    reports,
    gridScoped,
    gridId,
    rowModelType,
    additionalText,
    isUmd,
    usesAgGridProvider,
}: {
    reasonOrId: string | keyof MissingModuleErrors;
    moduleName: ValidationModuleName | ValidationModuleName[];
    // A batch of reports. Objects in-memory; JSON strings off the error-page URL — `combineMissingModuleParams`
    // encodes them because a flat string[] survives URL serialisation whereas an array of objects is stripped,
    // letting the docs page rebuild the exact per-report message the console shows.
    reports?: (MissingModuleReport | string)[];
    gridScoped: boolean;
    gridId: string;
    rowModelType: RowModelType;
    additionalText?: string;
    isUmd?: boolean;
    usesAgGridProvider?: boolean;
}) => {
    // Normalise the single-report form (top-level reasonOrId + moduleName) and the batched form (reports[],
    // decoding any that arrived JSON-encoded via the URL) to one list, so both share the path below.
    // `Array.isArray` guards the docs page: a large batch can truncate the reports URL param to a corrupt
    // string, which arrives here as a non-array — fall back to the single form rather than throwing.
    const allReports: MissingModuleReport[] =
        Array.isArray(reports) && reports.length
            ? reports.map(decodeReport).filter((report): report is MissingModuleReport => report != null)
            : [{ reasonOrId, moduleName, additionalText }];

    const resolvedReports = allReports.map((report) => ({
        reason: typeof report.reasonOrId === 'string' ? report.reasonOrId : MISSING_MODULE_REASONS[report.reasonOrId],
        resolvedModuleNames: resolveModuleNames(report.moduleName, rowModelType),
        additionalText: report.additionalText,
    }));

    if (isUmd) {
        return resolvedReports.map((report) => umdMissingModule(report.reason, report.resolvedModuleNames)).join('');
    }

    const allResolvedModuleNames = [...new Set(resolvedReports.flatMap((report) => report.resolvedModuleNames))];

    const explanations = resolvedReports
        .map((report) => explainMissingModule(report.reason, report.resolvedModuleNames, gridScoped, gridId))
        .join('\n');
    const explanation =
        `${explanations}${resolvedReports.length == 1 ? ' ' : '\n'}` +
        `Check if you have registered the module${allResolvedModuleNames.length == 1 ? '' : 's'}:\n`;

    const additionalTexts = [...new Set(resolvedReports.map((report) => report.additionalText).filter(Boolean))];
    const trailer = additionalTexts.length > 0 ? ` \n\n${additionalTexts.join('\n')}` : '';

    return (
        `${explanation}
${moduleImportMsg(allResolvedModuleNames, usesAgGridProvider)}` + trailer
    );
};

const missingChartsWithModule = (gridModule: 'IntegratedChartsModule' | 'SparklinesModule') => {
    return `${gridModule} must be initialised with an AG Charts module. One of \`AgChartsCommunityModule\` / \`AgChartsEnterpriseModule\`.

import { AgChartsEnterpriseModule } from 'ag-charts-enterprise';
import { ModuleRegistry } from 'ag-grid-community';
import { ${gridModule} } from 'ag-grid-enterprise';

ModuleRegistry.registerModules([${gridModule}.with(AgChartsEnterpriseModule)]);
    ` as const;
};

type RemovedFilterInstanceMethodParams = {
    colId: string;
    filterInstanceType: string;
    /** Set only for a Multi Filter child, as the error page reads every param it is sent as a string. */
    multiFilterMode?: 'handlers' | 'legacy';
};

const removedFilterInstanceMethod = (
    method: string,
    replacement: string,
    { colId, filterInstanceType, multiFilterMode }: RemovedFilterInstanceMethodParams
) => {
    const typedCall = multiFilterMode
        ? `\`getChildFilterInstance<${filterInstanceType}>(index)\` on the Multi Filter instance`
        : `\`api.getColumnFilterInstance<${filterInstanceType}>('${colId}')\``;
    return `\`${method}()\` was removed from grid-provided filter instances in v37, so this call does nothing. Use ${replacement} instead. To have TypeScript flag these calls, pass the filter type: ${typedCall}.`;
};

const removedFilterModelReplacement = ({ colId, multiFilterMode }: RemovedFilterInstanceMethodParams) =>
    multiFilterMode
        ? `api.getColumnFilterModel('${colId}')?.filterModels?.[index]`
        : `api.getColumnFilterModel('${colId}')`;

const removedDoesFilterPassReplacement = ({ colId, multiFilterMode }: RemovedFilterInstanceMethodParams) => {
    if (multiFilterMode === 'legacy') {
        return `\`doesFilterPass()\` on the Multi Filter instance from \`api.getColumnFilterInstance('${colId}')\`, which tests the whole Multi Filter`;
    }
    const handlerCall = `\`doesFilterPass()\` on the handler from \`api.getColumnFilterHandler('${colId}')\``;
    return multiFilterMode ? `${handlerCall}, which tests the whole Multi Filter` : handlerCall;
};

const clipboardApiError = (method: string) =>
    `Unable to use the Clipboard API (\`navigator.clipboard.${method}()\`). ` +
    'The reason why it could not be used has been logged on the web development console. ' +
    "For this reason the grid has defaulted to using a workaround which doesn't perform as well. " +
    'Either fix why Clipboard API is blocked, OR stop this message from appearing by setting grid ' +
    'property `suppressClipboardApi=true` (which will default the grid to using the workaround rather than the API.';

/**
 * NOTES on setting console messages:
 * 1. The message is a function that returns either a string or an array of any type.
 * 2. Returning an array enables the console to log actual objects / numbers / booleans nicely as this will be spread to the underlying console call instead of being cast to a string.
 * 3. Each entry should be followed by as const so that the IDE hover shows the actual message to aid devs
 * @knipIgnore Used in tests
 */
export const AG_GRID_ERRORS = {
    1: () => '`rowData` must be an array' as const,
    2: ({ nodeId }: { nodeId: string | undefined }) =>
        `Duplicate node id \`${nodeId}\` detected from \`getRowId\` callback, this could cause issues in your grid.` as const,
    4: ({ id }: { id: string }) => `Could not find row \`id=${id}\`, data item was not found for this id` as const,
    5: ({ data }: { data: any }) =>
        [
            `Could not find data item as object was not found.`,
            data,
            ' Consider using `getRowId` to help the Grid find matching row data',
        ] as const,
    6: () =>
        `\`groupHideOpenParents\` only works when specifying specific columns for \`colDef.showRowGroup\`` as const,
    7: () => 'Pivoting is not supported with aligned grids as it may produce different columns in each grid.' as const,
    8: ({ key }: { key: string }) => `Unknown key for navigation \`${key}\`` as const,
    9: ({ variable }: { variable: { cssName: string; defaultValue: number } }) =>
        `No value for \`${variable?.cssName}\`. This usually means that the grid has been initialised before styles have been loaded. The default value of \`${variable?.defaultValue}\` will be used and updated when styles load.` as const,
    10: retiredErrorMessage,
    11: () => 'No gridOptions provided to `createGrid`' as const,
    12: ({ colKey }: { colKey: string | Column }) => ['column ', colKey, ' not found'] as const,
    13: () =>
        'Could not find `rowIndex`, this means tasks are being executed on a `rowNode` that has been removed from the grid.' as const,
    14: ({ groupPrefix }: { groupPrefix: string }) =>
        `Row IDs cannot start with \`${groupPrefix}\`, this is a reserved prefix for AG Grid's row grouping feature.` as const,
    15: ({ expression }: { expression: any }) => ['value should be either a string or a function', expression] as const,
    16: ({ expression, params, e }: { expression: string; params: any; e: any }) =>
        [
            'Processing of the expression failed',
            'Expression = ',
            expression,
            'Params = ',
            params,
            'Exception = ',
            e,
        ] as const,
    17: () => 'you need either `field` or `valueSetter` set on `colDef` for editing to work' as const,
    18: () => `\`alignedGrids\` contains an \`undefined\` option.` as const,
    19: () => `\`alignedGrids\` - No api found on the linked grid.` as const,
    20: () =>
        `You may want to configure via a callback to avoid setup race conditions:
                     \`alignedGrids: () => [linkedGrid]\`` as const,
    21: () =>
        'pivoting is not supported with aligned grids. You can only use one of these features at a time in a grid.' as const,
    22: ({ key }: { key: string }) => `${key} is an initial property and cannot be updated.` as const,
    23: () =>
        'The return of `getRowHeight` cannot be zero. If the intention is to hide rows, use a filter instead.' as const,
    24: () => 'row height must be a number if not using standard row model' as const,
    25: ({ id }: { id: any }) =>
        [`The \`getRowId\` callback must return a string. The ID `, id, ` is being cast to a string.`] as const,
    26: ({ fnName, preDestroyLink }: { fnName: string; preDestroyLink: string }) => {
        return `Grid API function \`${fnName}()\` cannot be called as the grid has been destroyed.\n Either clear local references to the grid api, when it is destroyed, or check \`gridApi.isDestroyed()\` to avoid calling methods against a destroyed grid.\n To run logic when the grid is about to be destroyed use the \`gridPreDestroyed\` event. See: ${preDestroyLink}` as const;
    },
    27: ({ fnName, module }: { fnName: string; module: string }) =>
        `API function \`${fnName}\` not registered to module \`${module}\`` as const,
    28: () => '`setRowCount` cannot be used while using row grouping.' as const,
    29: () =>
        'tried to call `sizeColumnsToFit()` but the grid is coming back with zero width, maybe the grid is not visible yet on the screen?' as const,
    30: ({ toIndex }: { toIndex: number }) =>
        [
            'tried to insert columns in invalid location, toIndex = ',
            toIndex,
            'remember that you should not count the moving columns when calculating the new index',
        ] as const,
    32: () =>
        '`applyColumnState()` - the state attribute should be an array, however an array was not found. Please provide an array of items (one for each col you want to change) for state.' as const,
    33: () =>
        '`stateItem.aggFunc` must be a string. if using your own aggregation functions, register the functions first before using them in get/set state. This is because it is intended for the column state to be stored and retrieved as simple JSON.' as const,

    34: ({ key }: { key: string }) =>
        `the column type \`${key}\` is a default column type and cannot be overridden.` as const,
    35: () =>
        `Column type definitions \`columnTypes\` with a \`type\` attribute are not supported because a column type cannot refer to another column type. Only column definitions \`columnDefs\` can use the \`type\` attribute to refer to a column type.` as const,
    36: ({ type }: { type: string }) =>
        `\`colDef.type\` \`${type}\` does not correspond to defined \`gridOptions.columnTypes\`` as const,
    37: () => `Changing the column pinning status is not allowed with \`domLayout='print'\`` as const,
    38: ({ iconName }: { iconName: string }) =>
        `provided icon \`${iconName}\` needs to be a string or a function` as const,
    39: () =>
        'Applying column order broke a group where columns should be married together. Applying new order has been discarded.' as const,
    40: ({ error, method }: { error: any; method: string }) => `${error}\n${clipboardApiError(method)}` as const,
    41: () =>
        "Browser did not allow `document.execCommand('copy')`. Ensure `api.copySelectedRowsToClipboard()` is invoked via a user event, i.e. button click, otherwise the browser will prevent it for security reasons." as const,
    42: () => "Browser does not support `document.execCommand('copy')` for clipboard operations" as const,
    43: ({ iconName }: { iconName: string }) =>
        `As of v33, icon \`${iconName}\` is deprecated. Use the icon CSS name instead.` as const,
    44: () =>
        'Data type definition hierarchies (via the `extendsDataType` property) cannot contain circular references.' as const,
    45: ({ parentCellDataType }: { parentCellDataType: string }) =>
        `The data type definition \`${parentCellDataType}\` does not exist.` as const,
    46: () => 'The `baseDataType` property of a data type definition must match that of its parent.' as const,
    47: ({ cellDataType }: { cellDataType: string }) => `Missing data type definition - \`${cellDataType}\`` as const,
    48: ({ property, inferred, colId }: { property: string; inferred: boolean | undefined; colId?: string }) => {
        const inferredStr = inferred ? ' (inferred)' : '';
        const colIdStr = colId ? ` for column "${colId}"` : '';
        const parserHint = inferred && property === 'Parser' ? "\n  - `colDef.cellDataType = 'object'`" : '';
        return `Cell data type is \`object\`${inferredStr} but no Value \`${property}\` has been provided${colIdStr}. Please either provide an object data type definition with a Value \`${property}\`, or set:\n  - \`colDef.value${property}\`${parserHint}` as const;
    },
    49: ({ methodName }: { methodName: string }) =>
        `Framework component is missing the method \`${methodName}()\`` as const,
    50: ({ compName }: { compName: string | undefined }) =>
        `Could not find component \`${compName}\`, did you forget to configure this component?` as const,
    51: () => `Export cancelled. Export is not allowed as per your configuration.` as const,
    52: () => 'There is no `window` associated with the current `document`' as const,
    53: () => `unknown value type during csv conversion` as const,
    54: () => 'Could not find document body, it is needed for drag and drop and context menu.' as const,
    55: () => '`addRowDropZone` - A container target needs to be provided' as const,
    56: () =>
        '`addRowDropZone` - target already exists in the list of DropZones. Use `removeRowDropZone` before adding it again.' as const,
    57: () => 'unable to show popup filter, filter instantiation failed' as const,
    58: () => 'no values found for select cellEditor' as const,
    59: () => 'cannot select pinned rows' as const,
    60: () => 'cannot select node until it has finished loading' as const,
    61: retiredErrorMessage,
    62: ({ colId }: { colId: string }) => `\`setFilterModel()\` - no column found for colId: ${colId}` as const,
    63: ({ colId }: { colId: string }) =>
        `\`setFilterModel()\` - unable to fully apply model, filtering disabled for colId: ${colId}` as const,
    64: ({ colId }: { colId: string }) =>
        `\`setFilterModel()\` - unable to fully apply model, unable to create filter for colId: ${colId}` as const,
    65: () => 'filter missing setModel method, which is needed for `setFilterModel`' as const,
    66: () => 'filter API missing getModel method, which is needed for `getFilterModel`' as const,
    67: () => 'Filter is missing `isFilterActive()` method' as const,
    68: () => 'Column Filter API methods have been disabled as Advanced Filters are enabled.' as const,
    69: ({ guiFromFilter }: { guiFromFilter: any }) =>
        `\`getGui\` method from filter returned \`${guiFromFilter}\`; it should be a DOM element.` as const,
    70: ({ newFilter }: { newFilter: any }) =>
        `Grid option \`quickFilterText\` only supports string inputs, received: ${typeof newFilter}` as const,
    71: () => '`debounceMs` is ignored when apply button is present' as const,
    72: ({ keys }: { keys: string[] }) => [`ignoring \`FilterOptionDef\` as it is missing `, keys] as const,
    74: () => 'no filter options for filter' as const,
    75: () => 'Unknown button type specified' as const,
    76: ({ filterModelType }: { filterModelType: any }) =>
        [
            'Unexpected type of filter "',
            filterModelType,
            '", it looks like the filter was configured with incorrect Filter Options',
        ] as const,
    77: () => `Filter model is missing \`conditions\`` as const,
    78: () =>
        'Filter Model contains more conditions than `filterParams.maxNumConditions`. Additional conditions have been ignored.' as const,
    79: () => '`filterParams.maxNumConditions` must be greater than or equal to one.' as const,
    80: () => '`filterParams.numAlwaysVisibleConditions` must be greater than or equal to one.' as const,
    81: () =>
        '`filterParams.numAlwaysVisibleConditions` cannot be greater than `filterParams.maxNumConditions`.' as const,
    82: ({ param }: { param: any }) => `\`DateFilter\` \`${param}\` is not a number` as const,
    83: () => `\`DateFilter\` \`minValidYear\` should be <= \`maxValidYear\`` as const,
    84: () => `\`DateFilter\` \`minValidDate\` should be <= \`maxValidDate\`` as const,
    85: () =>
        '`DateFilter` should not have both `minValidDate` and `minValidYear` parameters set at the same time! `minValidYear` will be ignored.' as const,
    86: () =>
        '`DateFilter` should not have both `maxValidDate` and `maxValidYear` parameters set at the same time! `maxValidYear` will be ignored.' as const,
    87: () =>
        '`DateFilter` parameter `minValidDate` should always be lower than or equal to parameter `maxValidDate`.' as const,
    88: ({ index }: { index: number }) => `Invalid row index for \`ensureIndexVisible\`: ${index}` as const,
    89: () =>
        `A template was provided for Header Group Comp - templates are only supported for Header Comps (not groups)` as const,
    90: () => `datasource is missing \`getRows\` method` as const,
    91: () => 'Filter is missing method `doesFilterPass`' as const,
    92: () => `\`AnimationFrameService\` called but animation frames are off` as const,
    93: () => 'cannot add multiple ranges when `cellSelection.suppressMultiRanges = true`' as const,
    94: ({
        paginationPageSizeOption,
        pageSizeSet,
        pageSizesSet,
        pageSizeOptions,
    }: {
        paginationPageSizeOption: number;
        pageSizeSet: boolean;
        pageSizesSet: any;
        pageSizeOptions: any[];
    }) =>
        `\`paginationPageSize=${paginationPageSizeOption}\`${pageSizeSet ? '' : ' (default value)'}, but ${paginationPageSizeOption} is not included in${pageSizesSet ? '' : ' the default'} \`paginationPageSizeSelector=[${pageSizeOptions?.join(', ')}]\`.` as const,
    95: ({
        paginationPageSizeOption,
        paginationPageSizeSelector,
    }: {
        paginationPageSizeOption: number;
        paginationPageSizeSelector: string;
    }) =>
        `Either set \`${paginationPageSizeSelector}\` to an array that includes ${paginationPageSizeOption} or to \`false\` to disable the page size selector.` as const,
    96: ({ id, data }: { id: string; data: any }) =>
        [
            'Duplicate ID',
            id,
            'found for pinned row with data',
            data,
            'When `getRowId` is defined, it must return unique IDs for all pinned rows. Use the `rowPinned` parameter.',
        ] as const,
    97: ({ colId }: { colId: string }) => `cellEditor for column ${colId} is missing getGui() method` as const,
    98: () =>
        'popup cellEditor does not work with fullRowEdit - you cannot use them both - either turn off fullRowEdit, or stop using popup editors.' as const,
    99: () =>
        'Since v32, `api.hideOverlay()` does not hide the loading UI when the `loading` grid option is set. Set `loading=false` instead.' as const,
    // 100: ({ rowModelType }: { rowModelType: RowModelType }) =>
    //     `selectAll only available when rowModelType='clientSide', ie not ${rowModelType}` as const,
    101: ({
        propertyName,
        componentName,
        suggestions,
    }: {
        propertyName: string;
        componentName: string;
        suggestions: string[];
    }) =>
        [
            `Could not find \`${componentName}\` component. It was configured as "${propertyName}: \`${componentName}\`" but it wasn't found in the list of registered components.`,
            suggestions?.length ? `\n         Did you mean: \`[${suggestions.slice(0, 3)}]\`?\n` : '',
            `If using a custom component check it has been registered correctly.`,
        ].join('\n'),
    102: () => "`selectAll`: `filtered` only works when `gridOptions.rowModelType='clientSide'`" as const,
    103: () =>
        'Invalid selection state. When using client-side row model, the state must conform to `string[]`.' as const,
    104: ({ value, param }: { value: number; param: string }) =>
        `Numeric value ${value} passed to ${param} param will be interpreted as ${value} seconds. If this is intentional use \`${value}s\` to silence this warning.` as const,
    105: ({ e }: { e: any }) => [`chart rendering failed`, e] as const,
    106: () =>
        `Theming API and Legacy Themes are both used in the same page. A Theming API theme has been provided to the \`theme\` grid option, but the file (\`ag-grid.css\`) is also included and will cause styling issues. Remove \`ag-grid.css\` from the page. See the migration guide: ${getValidationDocLink()}/theming-migration/` as const,
    107: ({ key, value }: { key: string; value: unknown }) =>
        `Invalid value for theme param ${key} - ${value}` as const,
    108: ({ e }: { e: any }) => ['chart update failed', e] as const,
    109: ({ inputValue, allSuggestions }: { inputValue: string; allSuggestions: string[] }) => {
        const suggestions = _fuzzySuggestions({
            inputValue,
            allSuggestions,
            hideIrrelevant: true,
            maxSuggestions: 4,
        }).values;
        return [
            `Could not find \`${inputValue}\` aggregate function. It was configured as "aggFunc: \`${inputValue}\`" but it wasn't found in the list of registered aggregations.`,
            suggestions.length > 0 ? `\n         Did you mean: \`[${suggestions.slice(0, 3)}]\`?\n` : '',
            `If using a custom aggregation function check it has been registered correctly.`,
        ].join('\n');
    },
    110: () => '`groupHideOpenParents` only works when specifying specific columns for `colDef.showRowGroup`' as const,
    111: () =>
        'Invalid selection state. When `groupSelects` is enabled, the state must conform to `IServerSideGroupSelectionState`.' as const,
    113: () =>
        'Set Filter cannot initialise because you are using a row model that does not contain all rows in the browser. Either use a different filter type, or configure Set Filter such that you provide it with values' as const,
    114: ({ component }: { component: string }) =>
        `Could not find component with name of \`${component}\`. Is it in \`Vue.components\`?` as const,
    // 115: () => 'The provided selection state should be an object.' as const,
    116: () => 'Invalid selection state. The state must conform to `IServerSideSelectionState`.' as const,
    117: () => '`selectAll` must be of boolean type.' as const,
    118: () => 'Infinite scrolling must be enabled in order to set the row count.' as const,
    119: () => 'Unable to instantiate filter',
    120: () => '`MultiFloatingFilterComp` expects `MultiFilter` as its parent',
    121: () =>
        'a column you are grouping or pivoting by has objects as values. If you want to group by complex objects then either a) use a `colDef.keyCreator` (see AG Grid docs) or b) to `toString()` on the object to return a key' as const,
    122: () => 'could not find the document, document is empty' as const,
    123: () => 'Advanced Filter is only supported with the Client-Side Row Model or Server-Side Row Model.' as const,
    124: () => 'No active charts to update.' as const,
    125: ({ chartId }: { chartId: string }) =>
        `Unable to update chart. No active chart found with ID: ${chartId}.` as const,
    126: () => 'unable to restore chart as no chart model is provided' as const,
    127: ({ allRange }: { allRange?: boolean }) =>
        `unable to create chart as ${allRange ? 'there are no columns in the grid' : 'no range is selected'}.` as const,
    128: ({ feature }: { feature: string }) =>
        `${feature} is only available if using \`multiRow\` selection mode.` as const,
    129: ({ feature, rowModel }: { feature: string; rowModel: string }) =>
        `${feature} is only available if using \`clientSide\` or \`serverSide\` \`rowModelType\`, you are using \`${rowModel}\`.` as const,
    130: () => 'cannot multi select unless selection mode is `multiRow`' as const,
    // 131: () => 'cannot range select while selecting multiple rows' as const,
    132: () => 'Row selection features are not available unless `rowSelection` is enabled.' as const,
    133: ({ iconName }: { iconName: string }) =>
        `icon \`${iconName}\` function should return back a string or a dom object` as const,
    134: ({ iconName, suggestions }: { iconName: string; suggestions?: string[] }) =>
        [
            `Did not find icon \`${iconName}\``,
            suggestions?.length ? `Did you mean \`${suggestions.join('`, `')}\`?` : '',
        ]
            .filter(Boolean)
            .join('. '),
    135: () => `Data type of the new value does not match the cell data type of the column` as const,
    136: () =>
        `Unable to update chart as the \`type\` is missing. It must be either \`rangeChartUpdate\`, \`pivotChartUpdate\`, or \`crossFilterChartUpdate\`.` as const,
    137: ({ type, currentChartType }: { type: string; currentChartType: string }) =>
        `Unable to update chart as a \`${type}\` update type is not permitted on a ${currentChartType}.` as const,
    138: ({ chartType }: { chartType: string }) => `invalid chart type supplied: ${chartType}` as const,
    139: ({ customThemeName }: { customThemeName: string }) =>
        `a custom chart theme with the name \`${customThemeName}\` has been supplied but not added to the \`chartThemes\` list` as const,
    140: ({ name }: { name: string }) =>
        `no stock theme exists with the name \`${name}\` and no custom chart theme with that name was supplied to \`customChartThemes\`` as const,
    141: () => 'cross filtering with row grouping is not supported.' as const,
    142: () => 'cross filtering is only supported in the client side row model.' as const,
    143: ({ panel }: { panel: string | undefined }) => `\`${panel}\` is not a valid Chart Tool Panel name` as const,
    144: ({ type }: { type: string }) => `Invalid charts data panel group name supplied: \`${type}\`` as const,
    145: ({ group }: { group: string }) =>
        `As of v32, only one charts customize panel group can be expanded at a time. \`${group}\` will not be expanded.` as const,
    146: ({ comp }: { comp: string }) =>
        `Unable to instantiate component \`${comp}\` as its module hasn't been loaded. Add \`ValidationModule\` to see which module is required.` as const,
    147: ({ group }: { group: string }) => `Invalid charts customize panel group name supplied: \`${group}\`` as const,
    148: ({ group }: { group: string }) => `invalid \`chartGroupsDef\` config \`${group}\`` as const,
    149: ({ group, chartType }: { group: string; chartType: string }) =>
        `invalid \`chartGroupsDef\` config \`${group}.${chartType}\`` as const,
    150: () => `\`seriesChartTypes\` are required when the \`customCombo\` chart type is specified.` as const,
    151: ({ chartType }: { chartType: string }) =>
        `invalid chartType \`${chartType}\` supplied in \`seriesChartTypes\`, converting to \`line\` instead.` as const,
    152: ({ colId }: { colId: string }) =>
        `no \`seriesChartType\` found for colId = \`${colId}\`, defaulting to \`line\`.` as const,
    153: ({ chartDataType }: { chartDataType: string }) =>
        `unexpected \`chartDataType\` value \`${chartDataType}\` supplied, instead use \`category\`, \`series\` or \`excluded\`` as const,
    154: ({ colId }: { colId: string }) =>
        `cross filtering requires a \`agSetColumnFilter\` or \`agMultiColumnFilter\` to be defined on the column with id: ${colId}` as const,
    155: ({ option }: { option: string }) => `\`${option}\` is not a valid Chart Toolbar Option` as const,
    156: ({ panel }: { panel: string }) => `Invalid panel in \`chartToolPanelsDef.panels\`: \`${panel}\`` as const,
    157: ({ unrecognisedGroupIds }: { unrecognisedGroupIds: string[] }) =>
        ['unable to find group(s) for supplied groupIds:', unrecognisedGroupIds] as const,
    158: () => 'can not expand a column item that does not represent a column group header' as const,
    159: () =>
        'Invalid parameters for getMultipleSheetsAsExcel() or exportMultipleSheetsAsExcel(): `ExcelExportMultipleSheetParams.data` must contain at least one worksheet.' as const,
    160: () => `Export cancelled. Export is not allowed as per your configuration.` as const,
    161: () =>
        'The Excel Exporter is currently on Multi Sheet mode. End that operation by calling `api.getMultipleSheetAsExcel()` or `api.exportMultipleSheetsAsExcel()`' as const,
    162: ({ id, dataType }: { id: string; dataType: string }) =>
        `Unrecognized data type for excel export [${id}.dataType=${dataType}]` as const,
    163: ({ featureName }: { featureName: string }) =>
        `Excel table export does not work with ${featureName}. The exported Excel file will not contain any Excel tables.\nPlease turn off ${featureName} to enable Excel table exports.` as const,
    164: () => 'Unable to add data table to Excel sheet: A table already exists.' as const,
    165: () => 'Unable to add data table to Excel sheet: Missing required parameters.' as const,
    166: ({ unrecognisedGroupIds }: { unrecognisedGroupIds: string[] }) =>
        ['unable to find groups for these supplied groupIds:', unrecognisedGroupIds] as const,
    167: ({ unrecognisedColIds }: { unrecognisedColIds: string[] }) =>
        ['unable to find columns for these supplied colIds:', unrecognisedColIds] as const,
    168: () => '`detailCellRendererParams.template` should be function or string' as const,
    169: () =>
        'Reference to `eDetailGrid` was missing from the details template. Please add `data-ref="eDetailGrid"` to the template.' as const,
    170: ({ providedStrategy }: { providedStrategy: string }) =>
        `invalid \`cellRendererParams.refreshStrategy = ${providedStrategy}\` supplied, defaulting to \`refreshStrategy = 'rows'\`.` as const,
    171: () =>
        'could not find detail grid options for master detail, please set `gridOptions.detailCellRendererParams.detailGridOptions`' as const,
    172: () =>
        'could not find `getDetailRowData` for master / detail, please set `gridOptions.detailCellRendererParams.getDetailRowData`' as const,
    173: ({ group }: { group: string }) => `invalid \`chartGroupsDef\` config \`${group}\`` as const,
    174: ({ group, chartType }: { group: string; chartType: string }) =>
        `invalid \`chartGroupsDef\` config \`${group}.${chartType}\`` as const,
    175: ({ menuTabName, itemsToConsider }: { menuTabName: string; itemsToConsider: string[] }) =>
        [
            `Trying to render an invalid menu item \`${menuTabName}\`. Check that your \`menuTabs\` contains one of `,
            itemsToConsider,
        ] as const,
    176: ({ key }: { key: string }) => `unknown menu item type ${key}` as const,
    177: () =>
        `valid values for \`cellSelection.handle.direction\` are \`x\`, \`y\` and \`xy\`. Default to \`xy\`.` as const,
    178: ({ colId }: { colId: string }) => `column ${colId} is not visible` as const,
    179: () => '`totalValueGetter` should be either a function or a string (expression)' as const,
    180: () => '`agRichSelectCellEditor` requires `cellEditorParams.values` to be set' as const,
    181: () =>
        '`agRichSelectCellEditor` cannot have `multiSelect` and `allowTyping` set to `true`. AllowTyping has been turned off.' as const,
    182: () =>
        'you cannot mix `groupDisplayType = "multipleColumns"` with `treeData`, only one column can be used to display groups when doing tree data' as const,
    183: () => 'Group Column Filter only works on group columns. Please use a different filter.' as const,
    184: ({ parentGroupData, childNodeData }: { parentGroupData: any; childNodeData: any }) =>
        [`duplicate group keys for row data, keys should be unique`, [parentGroupData, childNodeData]] as const,
    185: ({ data }: { data: any }) => [`\`getDataPath()\` should not return an empty path`, [data]] as const,
    186: ({
        rowId,
        rowData,
        duplicateRowsData,
    }: {
        rowId: string | undefined;
        rowData: any;
        duplicateRowsData: any[];
    }) =>
        [
            `duplicate group keys for row data, keys should be unique`,
            rowId,
            rowData,
            ...(duplicateRowsData ?? []),
        ] as const,
    187: ({ rowId, firstData, secondData }: { rowId: string; firstData: any; secondData: any }) =>
        [
            `Duplicate node id ${rowId}. Row IDs are provided via the \`getRowId()\` callback. Please modify the \`getRowId()\` callback code to provide unique row id values.`,
            'first instance',
            firstData,
            'second instance',
            secondData,
        ] as const,
    188: ({ feature }: { feature: string }) =>
        `\`getRowId\` callback must be provided for ${feature} to work correctly.` as const,
    189: ({ startRow }: { startRow: number }) =>
        `invalid value ${startRow} for startRow, the value should be >= 0` as const,
    190: ({ rowGroupId, data }: { rowGroupId: string | undefined; data: any }) =>
        [
            `null and undefined values are not allowed for server side row model keys`,
            rowGroupId ? `column = ${rowGroupId}` : ``,
            `data is `,
            data,
        ] as const,
    // 191: () => `cannot multi select unless selection mode is 'multiRow'` as const,
    // 192: () => `cannot use range selection when multi selecting rows` as const,
    // 193: () => "cannot multi select unless selection mode is 'multiRow'" as const,
    194: ({ method }: { method: string }) =>
        `calling \`gridApi.${method}()\` is only possible when using \`rowModelType='clientSide'\`.` as const,
    195: ({ justCurrentPage }: { justCurrentPage: boolean | undefined }) =>
        `selecting just ${justCurrentPage ? 'current page' : 'filtered'} only works when \`gridOptions.rowModelType='clientSide'\`` as const,
    196: ({ key }: { key: string }) => `Provided ids must be of string type. Invalid id provided: ${key}` as const,
    197: () => '`toggledNodes` must be an array of string ids.' as const,
    // 198: () => `cannot multi select unless selection mode is 'multiRow'` as const,
    199: () =>
        `\`getSelectedNodes\` and \`getSelectedRows\` functions cannot be used with select all functionality with the server-side row model. Use \`api.getServerSideSelectionState()\` instead.` as const,
    200: missingModule,
    201: ({ rowModelType }: { rowModelType: string }) => `Could not find row model for rowModelType = ${rowModelType}`,

    202: () =>
        `\`getSelectedNodes\` and \`getSelectedRows\` functions cannot be used with \`groupSelectsChildren\` and the server-side row model. Use \`api.getServerSideSelectionState()\` instead.` as const,
    203: () =>
        'Server Side Row Model does not support Dynamic Row Height and Cache Purging. Either a) remove `getRowHeight()` callback or b) remove `maxBlocksInCache` property. Purging has been disabled.' as const,
    204: () =>
        'Server Side Row Model does not support Auto Row Height and Cache Purging. Either a) remove `colDef.autoHeight` or b) remove `maxBlocksInCache` property. Purging has been disabled.' as const,
    205: ({ duplicateIdText }: { duplicateIdText: string }) =>
        `Unable to display rows as duplicate row ids (${duplicateIdText}) were returned by the getRowId callback. Please modify the getRowId callback to provide unique ids.` as const,
    206: () => 'getRowId callback must be implemented for transactions to work. Transaction was ignored.' as const,
    207: () =>
        'The Set Filter Parameter `defaultToNothingSelected` value was ignored because it does not work when `excelMode` is used.' as const,
    208: () =>
        `Set Filter Value Formatter must return string values. Please ensure the Set Filter Value Formatter returns string values for complex objects.` as const,
    209: () =>
        `Set Filter Key Creator is returning null for provided values and provided values are primitives. Please provide complex objects. See ${getValidationDocLink()}/filter-set-filter-list/#filter-value-types` as const,
    210: () =>
        'Set Filter has a Key Creator, but provided values are primitives. Did you mean to provide complex objects?' as const,
    211: () =>
        'property `treeList=true` for Set Filter params, but you did not provide a `treeListPathGetter` or values of type Date.' as const,
    212: () =>
        `please review all your toolPanel components, it seems like at least one of them doesn't have an id` as const,
    213: () => 'Advanced Filter does not work with Filters Tool Panel. Filters Tool Panel has been disabled.' as const,
    214: ({ key }: { key: string }) => `unable to lookup Tool Panel as invalid key supplied: ${key}` as const,
    215: ({ key, validKeys }: { key: string; validKeys: string[] }) =>
        `the key ${key} is not a valid key for specifying a tool panel, valid keys are: ${(validKeys ?? []).join(',')}` as const,
    216: ({ name }: { name: string }) => `Missing component for \`${name}\`` as const,
    217: ({ invalidColIds }: { invalidColIds: any[] }) =>
        ['unable to find grid columns for the supplied colDef(s):', invalidColIds] as const,
    218: ({ property, defaultOffset }: { property: string; defaultOffset: number | undefined }) =>
        `${property} must be a number, the value you provided is not a valid number. Using the default of ${defaultOffset}px.` as const,
    219: ({ property }: { property: string }) => `Property ${property} does not exist on the target object.` as const,
    220: ({ lineDash }: { lineDash: string }) => `\`${lineDash}\` is not a valid \`lineDash\` option.` as const,
    221: () => `\`agAggregationComponent\` should only be used with the client and server side row model.` as const,
    222: () => `\`agFilteredRowCountComponent\` should only be used with the client side row model.` as const,
    223: () =>
        `\`agSelectedRowCountComponent\` should only be used with the client and server side row model.` as const,
    224: () => `\`agTotalAndFilteredRowCountComponent\` should only be used with the client side row model.` as const,
    225: () => '`agTotalRowCountComponent` should only be used with the client side row model.' as const,
    226: () => 'viewport is missing init method.' as const,
    227: () => 'menu item icon must be DOM node or string' as const,
    228: ({ menuItemOrString }: { menuItemOrString: string }) => `unrecognised menu item ${menuItemOrString}` as const,
    // 229: ({ index }: { index: number }) => ['invalid row index for ensureIndexVisible: ', index] as const,
    230: () =>
        '`detailCellRendererParams.template` is not supported by AG Grid React. To change the template, provide a Custom Detail Cell Renderer. See https://www.ag-grid.com/react-data-grid/master-detail-custom-detail/' as const,
    231: retiredErrorMessage,
    233: ({ methodName }: { methodName: string }) =>
        `Framework component is missing the method \`${methodName}()\`` as const,
    234: () =>
        'Group Column Filter does not work with the `colDef` property `field`. This property will be ignored.' as const,
    235: () =>
        'Group Column Filter does not work with the `colDef` property `filterValueGetter`. This property will be ignored.' as const,
    236: () =>
        'Group Column Filter does not work with the `colDef` property `filterParams`. This property will be ignored.' as const,
    237: () =>
        'Group Column Filter does not work with Tree Data enabled. Please disable Tree Data, or use a different filter.' as const,
    238: () => '`setRowCount` can only accept a positive row count.' as const,
    239: () =>
        'Theming API and Legacy Themes are both used in the same page. In v33 we released the Theming API as the new default method of styling the grid. See the migration docs https://www.ag-grid.com/react-data-grid/theming-migration/. Because no value was provided to the `theme` grid option it defaulted to themeQuartz. But the legacy themes file (`styles/ag-grid.css`) is also included and will cause styling issues.' as const,
    240: ({ theme }: { theme: any }) =>
        `theme grid option must be a Theming API theme object, a theme created with \`staticCssTheme\`, or the deprecated string \`legacy\`, received: ${theme}` as const,
    // 241: () => `cannot select multiple rows when rowSelection.mode is set to 'singleRow'` as const,
    // 242: () => 'cannot select multiple rows when using rangeSelect' as const,
    243: () => 'Failed to deserialize state - each provided state object must be an object.' as const,
    244: () => 'Failed to deserialize state - `selectAllChildren` must be a boolean value or undefined.' as const,
    245: () => 'Failed to deserialize state - `toggledNodes` must be an array.' as const,
    246: () => 'Failed to deserialize state - Every `toggledNode` requires an associated string id.' as const,
    247: () =>
        `Row selection state could not be parsed due to invalid data. Ensure all child state has \`toggledNodes\` or does not conform with the parent rule. \nPlease rebuild the selection state and reapply it.` as const,
    248: () => '`SetFloatingFilter` expects `SetFilter` as its parent' as const,
    249: () => 'Must supply a Value Formatter in Set Filter params when using a Key Creator' as const,
    250: () =>
        'Must supply a Key Creator in Set Filter params when `treeList = true` on a group column, and Tree Data or Row Grouping is enabled.' as const,
    251: ({ chartType }: { chartType: string }) =>
        `Unable to create chart as an invalid chartType = \`${chartType}\` was supplied.` as const,
    252: () =>
        'cannot get grid to draw rows when it is in the middle of drawing rows. \nYour code probably called a grid API method while the grid was in the render stage. \nTo overcome this, put the API call into a timeout, e.g. instead of `api.redrawRows()`, call `setTimeout(function() { api.redrawRows(); }, 0)`. \nTo see what part of your code that caused the refresh check this stacktrace.' as const,
    253: ({ version }: { version: string }) => ['Illegal version string: ', version] as const,
    254: () => 'Cannot create chart: no chart themes available.' as const,
    255: ({ point }: { point: number }) =>
        `Lone surrogate U+${point?.toString(16).toUpperCase()} is not a scalar value` as const,
    256: () => 'Unable to initialise. See validation error, or load `ValidationModule` if missing.' as const,
    257: () => missingChartsWithModule('IntegratedChartsModule'),
    258: () => missingChartsWithModule('SparklinesModule'),
    259: ({ part }: { part: any }) =>
        `the argument to \`theme.withPart\` must be a Theming API part object, received: ${part}` as const,
    260: ({
        propName,
        compName,
        gridScoped,
        gridId,
        rowModelType,
        usesAgGridProvider,
    }: {
        propName: string;
        compName: string;
        gridScoped: boolean;
        gridId: string;
        rowModelType: RowModelType;
        usesAgGridProvider?: boolean;
    }) =>
        missingModule({
            reasonOrId: `AG Grid \`${propName}\` component: \`${compName}\``,
            moduleName: USER_COMP_MODULES[compName as UserComponentName],
            gridId,
            gridScoped,
            rowModelType,
            usesAgGridProvider,
        }),
    261: () => 'As of v33, `column.isHovered()` is deprecated. Use `api.isColumnHovered(column)` instead.' as const,
    262: () =>
        'As of v33, icon key `smallDown` is deprecated. Use `advancedFilterBuilderSelectOpen` for Advanced Filter Builder dropdown, `selectOpen` for Select cell editor and dropdowns (e.g. Integrated Charts menu), `richSelectOpen` for Rich Select cell editor.' as const,
    263: () =>
        'As of v33, icon key `smallLeft` is deprecated. Use `panelDelimiterRtl` for Row Group Panel / Pivot Panel, `subMenuOpenRtl` for sub-menus.' as const,
    264: () =>
        'As of v33, icon key `smallRight` is deprecated. Use `panelDelimiter` for Row Group Panel / Pivot Panel, `subMenuOpen` for sub-menus.' as const,
    265: ({ colId }: { colId: string }) =>
        `Unable to infer chart data type for column \`${colId}\` if first data entry is null. Please specify \`chartDataType\`, or a \`cellDataType\` in the column definition. For more information, see ${getValidationDocLink()}/integrated-charts-range-chart#coldefchartdatatype .` as const,
    266: retiredErrorMessage,
    267: () =>
        'Detail grids can not use a different theme to the master grid, the `theme` detail grid option will be ignored.' as const,
    268: () => "Transactions aren't supported with tree data when using `treeDataChildrenField`" as const,
    269: () => "When `masterSelects: 'detail'`, detail grids must be configured with multi-row selection" as const,
    270: ({ id, parentId }: { id: string; parentId: string }) =>
        `Cycle detected for row with id=\`${id}\` and parent id=\`${parentId}\`. Resetting the parent for row with id=\`${id}\` and showing it as a root-level node.` as const,
    271: ({ id, parentId }: { id: string; parentId: string }) =>
        `Parent row not found for row with id=\`${id}\` and parent id=\`${parentId}\`. Showing row with id=\`${id}\` as a root-level node.` as const,
    // 272: () => NoModulesRegisteredError(),
    273: ({ providedId, usedId }: { providedId: string; usedId: string }) =>
        `Provided column id \`${providedId}\` was already in use, ensure all column and group ids are unique. Using \`${usedId}\` instead.` as const,
    274: retiredErrorMessage,
    // 275: missingRowModelTypeError,
    276: () => 'Row Numbers Row Resizer cannot be used when Grid Columns have `autoHeight` enabled.' as const,
    277: ({ colId }: { colId: string }) =>
        `\`enableFilterHandlers\` is set to true, but column \`${colId}\` does not have \`filter.doesFilterPass\` or \`filter.handler\` set.` as const,
    278: ({ colId }: { colId: string }) => `Unable to create filter handler for column \`${colId}\`` as const,
    279: (_: { name: DynamicBeanName }) => {}, // `Unable to create dynamic bean \`${name}\` during module init lifecycle, dynamic beans must be initialised on first use.` as const,
    280: ({ colId }: { colId: string }) =>
        `\`name\` must be provided for custom filter components for column \`${colId}\`` as const,
    281: ({ colId }: { colId: string }) =>
        `Filter for column \`${colId}\` does not have \`filterParams.buttons\`, but the new Filters Tool Panel has buttons configured. Either configure buttons for the filter, or disable buttons on the Filters Tool Panel.` as const,
    282: () => 'New filter tool panel requires `enableFilterHandlers: true`.' as const,
    283: retiredErrorMessage,
    284: retiredErrorMessage,
    285: retiredErrorMessage,
    286: retiredErrorMessage,
    287: () => '`api.doFilterAction()` requires `enableFilterHandlers = true' as const,
    288: () => '`api.getColumnFilterModel(key, true)` requires `enableFilterHandlers = true' as const,
    289: ({ rowModelType }: { rowModelType: string }) =>
        `Row Model \`${rowModelType}\` is not supported with Batch Editing` as const,
    290: ({ rowIndex, rowPinned }: { rowIndex: number; rowPinned: RowPinnedType }) =>
        `Row with index \`${rowIndex}\` and pinned state \`${rowPinned}\` not found` as const,
    291: () =>
        'License Key being set multiple times with different values. This can result in an incorrect license key being used,' as const,
    292: ({ colId }: { colId: string }) =>
        `The Multi Filter for column \`${colId}\` has buttons configured against the child filters. When \`enableFilterHandlers=true\`, buttons must instead be provided against the parent Multi Filter params. The child filter buttons will be ignored.` as const,
    293: () =>
        `The grid was initialised detached from the DOM and was then inserted into a Shadow Root. Theme styles are probably broken. Pass the \`themeStyleContainer\` grid option to let the grid know where in the document to insert theme CSS.` as const,
    294: () =>
        `When using the \`agRichSelectCellEditor\` setting \`filterListAsync = true\` requires \`allowTyping = true\` and the \`values()\` callback must return a Promise of filtered values.` as const,
    295: ({ blockedService }: { blockedService: string }) =>
        `\`colDef.allowFormula\` is not supported with ${blockedService}. Formulas has been turned off.`,
    296: () =>
        'Since v35, `api.hideOverlay()` does not hide the overlay when `activeOverlay` is set. Set `activeOverlay=null` instead.' as const,
    297: () =>
        '`api.hideOverlay()` does not hide the no matching rows overlay as it is only controlled by grid state. Set `suppressOverlays=["noMatchingRows"] to not show it.' as const,
    298: () => `Columns Tool Panel \`cancel\` button has no effect without the \`apply\` button.` as const,
    301: ({ key }: { key: string }) =>
        `Toolbar item \`${key}\` is missing the \`toolbarItem\` property and will not be rendered.` as const,
    302: ({
        itemName,
        moduleName,
        gridScoped,
        gridId,
        rowModelType,
    }: {
        itemName: string;
        moduleName: ValidationModuleName | ValidationModuleName[];
        gridScoped: boolean;
        gridId: string;
        rowModelType: RowModelType;
    }) =>
        missingModule({
            reasonOrId: `Toolbar item \`${itemName}\``,
            moduleName,
            gridId,
            gridScoped,
            rowModelType,
            additionalText: 'The item will not be rendered.',
        }),
    303: ({ key }: { key: string }) =>
        `Multiple toolbar items share the explicit key \`${key}\`. Only the first item is rendered.` as const,
    304: ({ dataType }: { dataType: string }) =>
        `Invalid \`calculatedColumns.dataTypes\` entry \`${dataType}\` - it must be a built-in data type or registered via \`dataTypeDefinitions\`. It has been ignored.` as const,
    305: () =>
        `The file input overlay is shown but no \`processFileInput\` is configured. The overlay will not work without a \`processFileInput\`.` as const,
    306: ({ version, name, message }: { version: string; name: string; message?: string }) =>
        `As of v${version}, \`${name}\` is deprecated. ${message ?? ''}`,
    307: ({
        objectName,
        name,
        suggestions,
        hasContext,
    }: {
        objectName: string;
        name: string;
        suggestions: string[];
        hasContext?: boolean;
    }) => {
        let message = `Invalid \`${objectName}\` property \`${name}\` did you mean any of these: ${(suggestions ?? [])
            .slice(0, 8)
            .map((s) => `\`${s}\``)
            .join(', ')}.`;
        if (hasContext) {
            message += `\nIf you are trying to annotate \`${objectName}\` with application data, use the \`${objectName}.context\` property instead.`;
        }
        return message;
    },
    308: ({
        version,
        apiMethod,
        replacement,
        message,
    }: {
        version: string;
        apiMethod: string;
        replacement?: string;
        message?: string;
    }) => {
        const replacementMessage = replacement ? `Please use \`${replacement}\` instead. ` : '';
        return `Since ${version} \`api.${apiMethod}\` is deprecated. ${replacementMessage}${message ?? ''}`;
    },
    309: ({ name, rowModel, supportedRowModels }: { name: string; rowModel: string; supportedRowModels?: string[] }) =>
        `\`${name}\` is not supported with the \`${rowModel}\` row model. It is only valid with: ${(supportedRowModels ?? []).join(', ')}.`,
    310: ({ objectName, url }: { objectName: string; url: string }) =>
        `One or more \`${objectName}\` properties are not recognised. For more info see: ${url}`,
    311: ({ functionName, rowModels }: { functionName: string; rowModels?: string[] }) =>
        `\`api.${functionName}\` can only be called when \`gridOptions.rowModelType\` is ${(rowModels ?? []).join(' or ')}.`,
    312: retiredErrorMessage,
    313: ({ paramsType, property }: { paramsType?: string; property: string }) =>
        `Unexpected property supplied. \`${paramsType}\` does not contain: \`${property}\`.`,
    314: ({
        key,
        expectedType,
        actualType,
        value,
    }: {
        key: string;
        expectedType: string;
        actualType: string;
        value?: unknown;
    }) => `\`${key}\` should be of type \`${expectedType}\` but received \`${actualType}\` (${String(value)}).`,
    315: ({
        key,
        failedKey,
        required,
        reason,
    }: {
        key: string;
        failedKey: string;
        required?: string[];
        reason?: string;
    }) => `\`${key}\` requires \`${failedKey}\` to be one of \`[${(required ?? []).join(', ')}]\`. ${reason ?? ''}`,
    316: ({ property, value, expectedType }: { property: string; value?: unknown; expectedType: string }) =>
        `Unable to update chart as invalid params supplied: \`${property}: ${String(value)}\`, expected \`${expectedType}\`.`,
    317: ({ property, min }: { property: string; min: number }) => `\`${property}\` should not be lower than ${min}.`,
    318: ({ feature, conflictsWith, advice }: { feature: string; conflictsWith: string; advice?: string }) => {
        const suffix = advice ? ` ${advice}` : '';
        return `${feature} is not supported with ${conflictsWith}.${suffix}`;
    },
    319: ({ feature, requirement }: { feature: string; requirement: string }) => `${feature} requires ${requirement}.`,
    320: ({ property, allowed, value }: { property: string; allowed?: string[]; value?: unknown }) => {
        const current = value !== undefined ? `, currently it's ${String(value)}` : '';
        return `\`${property}\` must be one of \`[${(allowed ?? []).join(', ')}]\`${current}.`;
    },
    321: ({ property, expected }: { property: string; expected: string }) => `\`${property}\` should be ${expected}.`,
    322: ({ message }: { message?: string }) => message ?? '',
    323: ({ validNames }: { validNames: string[] }) => {
        const names = (validNames ?? []).join(', ');
        return `\`paginationPanels\` expects an array of panel names or config objects: \`[${names}]\``;
    },
    324: ({ property, invalidItems }: { property: string; invalidItems?: unknown[] }) => {
        const items = (invalidItems ?? [])
            .map((item) =>
                typeof item === 'string' || item == null ? toStringWithNullUndefined(item) : JSON.stringify(item)
            )
            .join(', ');
        return `\`${property}\` must be an array of type \`(SortDirection | SortDef)[]\`, incorrect items are: \`[${items}]\``;
    },
    325: ({ property, value }: { property: string; value?: unknown }) =>
        `\`${property}\` must be an array with at least one element, currently it is \`[${String(value)}]\``,
    326: ({ defaultOption }: { defaultOption: string }) =>
        `ignoring \`defaultOption\` \`${defaultOption}\` as it is not one of the filter's \`filterOptions\`` as const,
    327: ({ pattern }: { pattern: string }) =>
        `ignoring \`filterParams.allowedCharPattern\` \`${pattern}\` as it does not compile to a character pattern` as const,
    328: ({ rowModel }: { rowModel: string }) =>
        `continuous \`fitCellContents\` auto-sizing is not supported by the '${rowModel}' row model, so it has been ignored` as const,
    329: ({ error }: { error: unknown }) => ['`shouldAutoSizeColumns` threw, so the auto-size was skipped:', error],
    330: ({ fontFamily, registeredFamilies }: { fontFamily: string; registeredFamilies: string[] }) =>
        `PDF font family "${fontFamily}" is not registered. Registered families: ${(registeredFamilies ?? []).join(', ')}.`,
    331: ({ rowId }: { rowId: string }) =>
        `Row ID \`${rowId}\` is reserved by AG Grid and should not be returned from \`getRowId\`.` as const,
    332: ({ replacements }: { replacements: string[] }) =>
        `Legacy theme CSS variables are set on the grid, but Theming API themes (including static CSS themes) ignore them, so they have no effect: ${(replacements ?? []).join(', ')}. Set the equivalent Theming API variable where there is one. See the migration guide: ${getValidationDocLink()}/theming-migration/` as const,
    333: ({ callback, error }: { callback: string; error: unknown }) => [`\`${callback}\` threw:`, error],
    334: () =>
        `\`GridChartsModule\` was deprecated in v33 — use \`IntegratedChartsModule\` instead.\n\n${missingChartsWithModule('IntegratedChartsModule')}` as const,
    335: ({ colId }: { colId: string }) =>
        `Column \`${colId}\` sets \`filter.handler\` or \`filter.doesFilterPass\`, which need \`enableFilterHandlers\`, so the default filter is used, as \`filter: true\` does.` as const,
    336: ({ colId, properties }: { colId: string; properties: string[] }) =>
        `\`calculatedColumns.processColDef\` returned \`${(properties ?? []).join('`, `')}\` for calculated column \`${colId}\`. These properties are always overridden for calculated columns and have been ignored.` as const,
    337: ({ colId }: { colId: string }) =>
        `\`setFilterCards\` on the New Filters Tool Panel was passed \`${colId}\`, which is not a column in the grid, so no card is shown for it.` as const,
    338: () =>
        '`success()` or `fail()` was called more than once for the same Server-Side Row Model request, so the later call was ignored.' as const,
    339: ({ field, key }: { field: string; key: string }) =>
        `The value for field \`${field}\` was not set, as \`${key}\` on that path is not an object. Use a \`valueSetter\` to set this value.` as const,
    340: ({ field }: { field: string }) =>
        `Field \`${field}\` contains \`__proto__\`, which field paths do not support, so the column shows no value and its edits are refused. Use a \`valueGetter\` and \`valueSetter\` instead.` as const,
    341: ({ colId }: { colId: string }) =>
        `Advanced Filter model names colId \`${colId}\`, but no column has this id, so that condition cannot be applied.` as const,
    342: ({ colId }: { colId: string }) =>
        `Advanced Filter model names column \`${colId}\`, which is not available in the Advanced Filter, so that condition cannot be applied. A column is available when filtering is enabled on it and it is visible, grouped, or \`includeHiddenColumnsInAdvancedFilter\` is set.` as const,
    343: () =>
        `A custom filter component is used without \`enableFilterHandlers\` set, so it runs in legacy filter mode. ${legacyFilterModeAdvice()}` as const,
    344: () =>
        `A custom floating filter component is used without \`enableFilterHandlers\` set, so it runs in legacy filter mode. ${legacyFilterModeAdvice()}` as const,
    345: () =>
        `The \`filterModified\` event is listened to without \`enableFilterHandlers\` set. It is deprecated and does not fire with filter handlers; use \`filterUiChanged\` or \`floatingFilterUiChanged\` instead. ${legacyFilterModeAdvice()}` as const,
    346: () =>
        `A Multi Filter sets \`buttons\` or \`closeOnApply\` without \`enableFilterHandlers\` set. With filter handlers, buttons on the child filters are ignored and buttons on the Multi Filter apply to all of its children. ${legacyFilterModeAdvice()}` as const,
    347: () =>
        `A legacy Multi Filter method (\`getModel\`, \`setModel\`, \`isFilterActive\`, \`doesFilterPass\`, \`applyModel\` or \`getModelFromUi\`) was called without \`enableFilterHandlers\` set. With filter handlers, the Multi Filter instance does not have these methods; use the grid's filter model API instead. ${legacyFilterModeAdvice()}` as const,
    348: () =>
        `\`enableFilterHandlers: false\` is deprecated. Legacy filter mode will be removed in a future major version. See ${legacyFilterMigrationLink()}` as const,
    349: () =>
        `The \`theme\` grid option is a static CSS theme, but legacy theme CSS from \`ag-grid-community/styles\` is loaded. Static CSS themes use the CSS files in \`ag-grid-community/css\`, which cannot be combined with the legacy files. See ${getValidationDocLink()}/theming-static-css/` as const,
    350: ({ linked }: { linked: boolean }) =>
        `The \`theme\` grid option is a static CSS theme, but \`ag-grid-community/css/${_staticCssGridFile(linked)}.css\` has not loaded, so the grid is unstyled. Load it before creating the grid. See ${getValidationDocLink()}/theming-static-css/` as const,
    351: ({ iconSet, linked, file }: { iconSet: string; linked: boolean; file: string }) =>
        `The grid's static CSS theme uses the \`${iconSet}\`${linked ? ' (linked)' : ''} icon set, but its CSS has not loaded, so the grid has no icons. Load \`ag-grid-community/css/${file}.css\` after \`${_staticCssGridFile(linked)}.css\`. See ${getValidationDocLink()}/theming-static-css/#loading-icon-sets` as const,
    352: ({ options }: { options: string[] }) =>
        `\`${(options ?? []).join('`, `')}\` have no effect with a static CSS theme, because the grid injects no styles. See ${getValidationDocLink()}/theming-static-css/` as const,
    353: ({ option, value, valid }: { option: string; value: string; valid: string }) =>
        `\`staticCssTheme\` was given an unknown ${option}: \`${value}\`, so it has no effect. Valid values are ${valid}. See ${getValidationDocLink()}/theming-static-css/` as const,
    354: ({ linked }: { linked: boolean }) =>
        `The grid's static CSS theme ${linked ? 'sets' : 'does not set'} \`useLinkedImages\`, but \`${_staticCssGridFile(!linked)}.css\` is loaded. Load \`ag-grid-community/css/${_staticCssGridFile(linked)}.css\` instead, and the matching icon set file. See ${getValidationDocLink()}/theming-static-css/#linked-images` as const,
    355: (params: RemovedFilterInstanceMethodParams) =>
        removedFilterInstanceMethod('getModel', `\`${removedFilterModelReplacement(params)}\``, params),
    356: (params: RemovedFilterInstanceMethodParams) =>
        removedFilterInstanceMethod(
            'setModel',
            params.multiFilterMode
                ? `\`api.setColumnFilterModel('${params.colId}', { filterType: 'multi', filterModels })\`, with this filter's model at its index in \`filterModels\``
                : `\`api.setColumnFilterModel('${params.colId}', model)\``,
            params
        ),
    357: (params: RemovedFilterInstanceMethodParams) =>
        removedFilterInstanceMethod('isFilterActive', `\`${removedFilterModelReplacement(params)} != null\``, params),
    358: (params: RemovedFilterInstanceMethodParams) =>
        removedFilterInstanceMethod('doesFilterPass', removedDoesFilterPassReplacement(params), params),
    359: () =>
        'The grid was destroyed before the export ran, so no file was produced. Await the export call before destroying the grid.' as const,
    360: ({ e }: { e: unknown }) => ['Export failed', e] as const,
    361: ({ file, cssVersion, gridVersion }: { file: string; cssVersion: string; gridVersion: string }) =>
        `\`ag-grid-community/css/${file}.css\` is from AG Grid ${cssVersion}, but the grid is ${gridVersion}. Load the CSS files from the same version as the grid. See ${getValidationDocLink()}/theming-static-css/` as const,
    362: ({ mode }: { mode: string }) =>
        `Theme mode \`${mode}\` is a reserved name, so the params set for it are ignored. Use a different mode name. See ${getValidationDocLink()}/theming-colors/#theme-modes` as const,
    363: () =>
        'Invalid Excel worksheet data. No file was produced. Generate each sheet separately with getSheetDataForExcel() in the current export process; do not repeat a sheet or reuse data from a completed or discarded process.' as const,
    364: ({ dataType }: { dataType: string }) =>
        `An Excel cell value is incompatible with its declared type '${dataType}'. The value was exported as text. Check the cell's data.type or the Excel style's dataType.` as const,
    365: () =>
        "Invalid Excel tabColor. Use a six-digit RGB hex colour such as '#127ABC'. The worksheet will use Excel's default tab colour." as const,
    366: ({ key }: { key: string }) =>
        `Grid option \`${key}\` is a reserved name, so it is ignored. Remove it from the options passed to \`updateGridOptions\`.` as const,
    367: ({ reason, snapshot }: { reason: string; snapshot: boolean }) =>
        `Cannot create an Excel PivotTable (${reason}). ${snapshot ? 'Exporting a static snapshot.' : 'No file produced. Check the source and options or set exportAsExcelPivotTable to false.'}` as const,
    368: ({ option }: { option: string }) =>
        `Excel PivotTable cannot match ${option} exactly. Using the closest native layout.` as const,
    369: ({ key, plugin }: { key: string; plugin: string }) =>
        `Grid option \`${key}\` is also set by the ${plugin} module, which overrides it.` as const,
    370: ({ plugin }: { plugin: string }) =>
        `${plugin} is a per-grid module. Pass it in the \`modules\` of \`createGrid\` rather than registering it globally.` as const,
    // When adding a code above this line, raise `MAX_ERROR_ID` below to match.
};

export type ErrorMap = typeof AG_GRID_ERRORS;
export type ErrorId = keyof ErrorMap;

/**
 * Ceiling of the error-code range the docs site generates a page for, so a code dropped from
 * `AG_GRID_ERRORS` keeps the page that the client-side hop to `/archive/<version>/` has to run on.
 *
 * Pin it and only ever raise it — deriving it from the highest key would shrink when that code is
 * removed, taking its page with it. `errorText.test.ts` asserts it covers every live code.
 *
 * @knipIgnore Read by the docs site's error-page route
 */
export const MAX_ERROR_ID = 370;

type ErrorValue<TId extends ErrorId | null> = TId extends ErrorId ? ErrorMap[TId] : never;
export type GetErrorParams<TId extends ErrorId> =
    ErrorValue<TId> extends (params: infer P) => any ? (P extends Record<string, any> ? P : undefined) : never;

/** Diagnostic call arguments: just the id, or the id plus params when the error declares them. */
export type LogArgs<TId extends ErrorId> =
    GetErrorParams<TId> extends undefined ? [id: TId] : [id: TId, params: GetErrorParams<TId>];

export function getError<TId extends ErrorId, TParams extends GetErrorParams<TId>>(errorId: TId, args: TParams): any[] {
    const msgOrFunc: ErrorMap[TId] = AG_GRID_ERRORS[errorId];

    if (!msgOrFunc) {
        return [`Missing error text for error id ${errorId}!`];
    }

    const errorBody = msgOrFunc(args as any);
    const errorLink = getErrorLink(errorId, args);
    const errorSuffix = `\nSee ${errorLink}`;
    return Array.isArray(errorBody) ? [...errorBody, errorSuffix] : [errorBody, errorSuffix];
}

const MISSING_MODULE_REASONS = {
    1: 'Charting Aggregation',
    2: '`pivotResultFields`',
    3: '`setTooltip`',
    4: 'the `isAnyOf` / `isNoneOf` filter options in the Advanced Filter',
} as const;

export type MissingModuleErrors = typeof MISSING_MODULE_REASONS;
