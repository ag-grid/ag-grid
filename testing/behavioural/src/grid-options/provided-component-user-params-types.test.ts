import type {
    AgGridCommon,
    AggregationStatusPanelUserParams,
    BigIntFilterUserParams,
    BigIntFloatingFilterUserParams,
    CheckboxCellEditorUserParams,
    CheckboxCellRendererUserParams,
    ColumnSelectionPanelUserParams,
    ColumnsToolPanelUserParams,
    DateCellEditorUserParams,
    DateFilterUserParams,
    DateStringCellEditorUserParams,
    DetailCellRendererUserParams,
    FiltersToolPanelUserParams,
    FormulaCellEditorUserParams,
    GroupCellRendererUserParams,
    HeaderGroupUserParams,
    HeaderUserParams,
    IAggregationStatusPanelParams,
    IBigIntFilterParams,
    IBigIntFloatingFilterParams,
    ICellEditorParams,
    ICellRendererParams,
    ICheckboxCellRendererParams,
    IColumnSelectionPanelParams,
    IDateCellEditorParams,
    IDateFilterParams,
    IDateStringCellEditorParams,
    IDetailCellRendererParams,
    IFloatingFilterParams,
    IFormulaCellEditorParams,
    IGroupCellRendererParams,
    IHeaderGroupParams,
    IHeaderParams,
    IInputToolbarItemParams,
    ILargeTextEditorParams,
    IMultiFilterParams,
    INumberCellEditorParams,
    INumberFilterParams,
    INumberFloatingFilterParams,
    IProvidedFilterParams,
    IProvidedStatusPanelParams,
    IRichCellEditorParams,
    IScalarFilterParams,
    ISelectCellEditorParams,
    ISetFilterParams,
    ISimpleFilterParams,
    ISparklineCellRendererParams,
    ITextCellEditorParams,
    ITextFilterParams,
    ITextFloatingFilterParams,
    IToolPanelColumnCompParams,
    IToolPanelFiltersCompParams,
    IToolPanelNewFiltersCompParams,
    InputToolbarItemUserParams,
    LargeTextCellEditorUserParams,
    MenuToolbarItemUserParams,
    MultiFilterUserParams,
    NewFiltersToolPanelUserParams,
    NumberCellEditorUserParams,
    NumberFilter,
    NumberFilterUserParams,
    NumberFloatingFilterUserParams,
    ProvidedFilterUserParams,
    ProvidedStatusPanelUserParams,
    RichCellEditorParams,
    RichSelectCellEditorUserParams,
    ScalarFilterUserParams,
    SelectCellEditorUserParams,
    SelectableFilterParams,
    SelectableFilterUserParams,
    SetFilterUserParams,
    SimpleFilterUserParams,
    SparklineCellRendererUserParams,
    TextCellEditorUserParams,
    TextFilter,
    TextFilterUserParams,
    TextFloatingFilterUserParams,
    TextInputFloatingFilterUserParams,
    ToolbarMenuItemParams,
} from 'ag-grid-community';
import type { CustomCellEditorProps } from 'ag-grid-react';

const accept = <T>(value: T): T => value;

type RequiredKeys<T> = { [K in keyof T]-?: {} extends Pick<T, K> ? never : K }[keyof T];
type OwnKeys<T, TBase> = Exclude<keyof T, keyof TBase>;
type ValidationParams<T extends { getValidationErrors?: (params: any) => unknown }> = Parameters<
    NonNullable<T['getValidationErrors']>
>[0];

const validate = () => null;

type RichKeys =
    | 'values'
    | 'valuesPage'
    | 'valuesPageInitialStartRow'
    | 'valuesPageSize'
    | 'valuesPageLoadThreshold'
    | 'cellHeight'
    | 'cellRenderer'
    | 'cellRendererParams'
    | 'allowTyping'
    | 'filterList'
    | 'filterListAsync'
    | 'searchType'
    | 'highlightMatch'
    | 'suppressSelectionCheckmark'
    | 'multiSelect'
    | 'suppressDeselectAll'
    | 'suppressMultiSelectPillRenderer'
    | 'searchDebounceDelay'
    | 'valuePlaceholder'
    | 'valueListGap'
    | 'valueListMaxHeight'
    | 'valueListMaxWidth'
    | 'formatValue'
    | 'parseValue';
type SelectKeys = 'values' | 'valueListGap' | 'valueListMaxHeight' | 'valueListMaxWidth';

describe('provided cell editor user params types', () => {
    it('accept every user option and an empty object', () => {
        accept<TextCellEditorUserParams>({
            useFormatter: true,
            maxLength: 10,
            browserAutoComplete: false,
            getValidationErrors: validate,
        });
        accept<LargeTextCellEditorUserParams>({
            maxLength: 10,
            rows: 5,
            cols: 20,
            browserAutoComplete: 'off',
            getValidationErrors: validate,
        });
        accept<NumberCellEditorUserParams>({
            min: 0,
            max: 10,
            precision: 2,
            step: 0.5,
            showStepperButtons: true,
            preventStepping: false,
            browserAutoComplete: true,
            getValidationErrors: ({ value }) => (value != null && value > 5 ? ['too big'] : null),
        });
        accept<DateCellEditorUserParams>({
            min: '2020-01-01',
            max: new Date(),
            step: 1,
            includeTime: true,
            browserAutoComplete: true,
            getValidationErrors: ({ value }) => (value instanceof Date ? null : ['missing']),
        });
        accept<DateStringCellEditorUserParams>({
            min: '2020-01-01',
            max: new Date(),
            step: 1,
            includeTime: false,
            browserAutoComplete: true,
            getValidationErrors: ({ value }) => (value?.startsWith('2') ? null : ['bad']),
        });
        accept<FormulaCellEditorUserParams>({ validateFormulas: true, getValidationErrors: validate });
        accept<CheckboxCellEditorUserParams>({ getValidationErrors: ({ value }) => (value ? null : ['tick it']) });

        accept<TextCellEditorUserParams>({});
        accept<LargeTextCellEditorUserParams>({});
        accept<NumberCellEditorUserParams>({});
        accept<DateCellEditorUserParams>({});
        accept<DateStringCellEditorUserParams>({});
        accept<FormulaCellEditorUserParams>({});
        accept<CheckboxCellEditorUserParams>({});
    });

    it('reject grid-supplied fields', () => {
        accept<TextCellEditorUserParams>({
            // @ts-expect-error -- grid-supplied field, not a user option
            value: 'a',
        });
        accept<LargeTextCellEditorUserParams>({
            // @ts-expect-error -- grid-supplied field, not a user option
            rowIndex: 0,
        });
        accept<NumberCellEditorUserParams>({
            // @ts-expect-error -- grid-supplied field, not a user option
            eventKey: null,
        });
        accept<DateCellEditorUserParams>({
            // @ts-expect-error -- grid-supplied field, not a user option
            cellStartedEdit: true,
        });
        accept<DateStringCellEditorUserParams>({
            // @ts-expect-error -- grid-supplied field, not a user option
            context: {},
        });
        accept<FormulaCellEditorUserParams>({
            // @ts-expect-error -- grid-supplied field, not a user option
            node: null!,
        });
        accept<CheckboxCellEditorUserParams>({
            // @ts-expect-error -- grid-supplied field, not a user option
            column: null!,
        });
        accept<TextCellEditorUserParams>({
            // @ts-expect-error -- grid-supplied field, not a user option
            api: null!,
        });
    });

    it('hold the same options as the existing editor interfaces', () => {
        expectTypeOf<keyof TextCellEditorUserParams>().toEqualTypeOf<
            OwnKeys<ITextCellEditorParams, ICellEditorParams> | 'getValidationErrors'
        >();
        expectTypeOf<ITextCellEditorParams>().toExtend<TextCellEditorUserParams>();
        expectTypeOf<keyof LargeTextCellEditorUserParams>().toEqualTypeOf<
            OwnKeys<ILargeTextEditorParams, ICellEditorParams> | 'getValidationErrors'
        >();
        expectTypeOf<ILargeTextEditorParams>().toExtend<LargeTextCellEditorUserParams>();
        expectTypeOf<keyof NumberCellEditorUserParams>().toEqualTypeOf<
            OwnKeys<INumberCellEditorParams, ICellEditorParams> | 'getValidationErrors'
        >();
        expectTypeOf<INumberCellEditorParams>().toExtend<NumberCellEditorUserParams>();
        expectTypeOf<keyof DateCellEditorUserParams>().toEqualTypeOf<
            OwnKeys<IDateCellEditorParams, ICellEditorParams> | 'getValidationErrors'
        >();
        expectTypeOf<IDateCellEditorParams>().toExtend<DateCellEditorUserParams>();
        expectTypeOf<keyof DateStringCellEditorUserParams>().toEqualTypeOf<
            OwnKeys<IDateStringCellEditorParams, ICellEditorParams> | 'getValidationErrors'
        >();
        expectTypeOf<IDateStringCellEditorParams>().toExtend<DateStringCellEditorUserParams>();
        expectTypeOf<keyof FormulaCellEditorUserParams>().toEqualTypeOf<
            OwnKeys<IFormulaCellEditorParams, ICellEditorParams> | 'getValidationErrors'
        >();
        expectTypeOf<IFormulaCellEditorParams>().toExtend<FormulaCellEditorUserParams>();
    });

    it('leave getValidationErrors off the existing select and rich select interfaces', () => {
        type Row = { id: string };
        type Ctx = { locale: string };
        expectTypeOf<keyof IRichCellEditorParams>().toEqualTypeOf<RichKeys>();
        expectTypeOf<keyof ISelectCellEditorParams>().toEqualTypeOf<SelectKeys>();

        expectTypeOf<
            ValidationParams<RichCellEditorParams<Row, string, Ctx>>['cellEditorParams']['context']
        >().toEqualTypeOf<Ctx>();
        expectTypeOf<ValidationParams<RichCellEditorParams<Row, string, Ctx>>['value']>().toEqualTypeOf<
            string | null | undefined
        >();
    });

    it('allow an interface to extend both the grid-supplied and the existing select params', () => {
        type Row = { id: string };
        type Ctx = { locale: string };
        interface SelectParams extends ICellEditorParams<Row, string, Ctx>, ISelectCellEditorParams {}
        interface ReactSelectParams extends CustomCellEditorProps<Row, string>, ISelectCellEditorParams<string> {}
        interface RichSelectParams
            extends Omit<ICellEditorParams<Row, string, Ctx>, 'parseValue' | 'formatValue'>, IRichCellEditorParams {}

        expectTypeOf<ValidationParams<SelectParams>['cellEditorParams']['data']>().toEqualTypeOf<Row>();
        expectTypeOf<ValidationParams<ReactSelectParams>['cellEditorParams']['data']>().toEqualTypeOf<Row>();
        expectTypeOf<ValidationParams<RichSelectParams>['cellEditorParams']['data']>().toEqualTypeOf<Row>();
    });

    it('leave the existing editor interfaces unchanged', () => {
        expectTypeOf<OwnKeys<ITextCellEditorParams, ICellEditorParams>>().toEqualTypeOf<
            'useFormatter' | 'maxLength' | 'browserAutoComplete'
        >();
        expectTypeOf<RequiredKeys<ITextCellEditorParams>>().toEqualTypeOf<
            RequiredKeys<ICellEditorParams> | 'useFormatter'
        >();
        expectTypeOf<ITextCellEditorParams>().toExtend<ICellEditorParams>();

        expectTypeOf<OwnKeys<ILargeTextEditorParams, ICellEditorParams>>().toEqualTypeOf<
            'maxLength' | 'rows' | 'cols' | 'browserAutoComplete'
        >();
        expectTypeOf<RequiredKeys<ILargeTextEditorParams>>().toEqualTypeOf<
            RequiredKeys<ICellEditorParams> | 'maxLength' | 'rows' | 'cols'
        >();
        expectTypeOf<ILargeTextEditorParams>().toExtend<ICellEditorParams>();

        expectTypeOf<OwnKeys<INumberCellEditorParams, ICellEditorParams>>().toEqualTypeOf<
            'min' | 'max' | 'precision' | 'step' | 'showStepperButtons' | 'preventStepping' | 'browserAutoComplete'
        >();
        expectTypeOf<RequiredKeys<INumberCellEditorParams>>().toEqualTypeOf<RequiredKeys<ICellEditorParams>>();
        expectTypeOf<INumberCellEditorParams>().toExtend<ICellEditorParams<any, number>>();

        type DateKeys = 'min' | 'max' | 'step' | 'includeTime' | 'browserAutoComplete';
        expectTypeOf<OwnKeys<IDateCellEditorParams, ICellEditorParams>>().toEqualTypeOf<DateKeys>();
        expectTypeOf<RequiredKeys<IDateCellEditorParams>>().toEqualTypeOf<RequiredKeys<ICellEditorParams>>();
        expectTypeOf<IDateCellEditorParams>().toExtend<ICellEditorParams<any, Date>>();
        expectTypeOf<OwnKeys<IDateStringCellEditorParams, ICellEditorParams>>().toEqualTypeOf<DateKeys>();
        expectTypeOf<RequiredKeys<IDateStringCellEditorParams>>().toEqualTypeOf<RequiredKeys<ICellEditorParams>>();
        expectTypeOf<IDateStringCellEditorParams>().toExtend<ICellEditorParams<any, string>>();

        expectTypeOf<OwnKeys<IFormulaCellEditorParams, ICellEditorParams>>().toEqualTypeOf<'validateFormulas'>();
        expectTypeOf<RequiredKeys<IFormulaCellEditorParams>>().toEqualTypeOf<RequiredKeys<ICellEditorParams>>();
        expectTypeOf<IFormulaCellEditorParams>().toExtend<ICellEditorParams>();

        expectTypeOf<RequiredKeys<IRichCellEditorParams>>().toEqualTypeOf<never>();
        expectTypeOf<keyof RichCellEditorParams>().toEqualTypeOf<
            RichKeys | Exclude<keyof ICellEditorParams, 'parseValue' | 'formatValue'>
        >();

        expectTypeOf<RequiredKeys<ISelectCellEditorParams>>().toEqualTypeOf<'values'>();
    });
});

describe('provided cell renderer user params types', () => {
    type Athlete = { athlete: string };
    type Medal = { year: number; gold: number };
    const detailGridOptions = { columnDefs: [{ field: 'year' as const }] };
    const getDetailRowData = () => {};

    it('accept every user option, and an empty object where every option is optional', () => {
        accept<CheckboxCellRendererUserParams>({ disabled: true });
        accept<SparklineCellRendererUserParams>({ sparklineOptions: { type: 'bar' } });
        accept<DetailCellRendererUserParams<Athlete, Medal>>({
            detailGridOptions,
            getDetailRowData: ({ data, successCallback }) => successCallback([{ year: data.athlete.length, gold: 1 }]),
            refreshStrategy: 'everything',
            template: ({ data }) => `<div>${data?.athlete}</div>`,
            getFindMatches: () => 0,
        });
        accept<DetailCellRendererUserParams>({ detailGridOptions, getDetailRowData, template: '<div></div>' });

        accept<CheckboxCellRendererUserParams>({});
        accept<SparklineCellRendererUserParams>({});
        accept<DetailCellRendererUserParams>({ detailGridOptions, getDetailRowData });
    });

    it('reject grid-supplied fields', () => {
        accept<CheckboxCellRendererUserParams>({
            // @ts-expect-error -- grid-supplied field, not a user option
            value: true,
        });
        accept<CheckboxCellRendererUserParams>({
            // @ts-expect-error -- grid-supplied field, not a user option
            node: null!,
        });
        accept<SparklineCellRendererUserParams>({
            // @ts-expect-error -- grid-supplied field, not a user option
            createSparkline: null!,
        });
        accept<SparklineCellRendererUserParams>({
            // @ts-expect-error -- grid-supplied field, not a user option
            value: [1, 2],
        });
        accept<DetailCellRendererUserParams>({
            detailGridOptions,
            getDetailRowData,
            // @ts-expect-error -- grid-supplied field, not a user option
            pinned: 'left',
        });
        accept<DetailCellRendererUserParams>({
            detailGridOptions,
            getDetailRowData,
            // @ts-expect-error -- grid-supplied field, not a user option
            node: null!,
        });
    });

    it('hold the same options as the existing renderer interfaces', () => {
        expectTypeOf<keyof CheckboxCellRendererUserParams>().toEqualTypeOf<
            OwnKeys<ICheckboxCellRendererParams, ICellRendererParams>
        >();
        expectTypeOf<ICheckboxCellRendererParams>().toExtend<CheckboxCellRendererUserParams>();
        expectTypeOf<keyof SparklineCellRendererUserParams>().toEqualTypeOf<
            Exclude<OwnKeys<ISparklineCellRendererParams, ICellRendererParams>, 'createSparkline'>
        >();
        expectTypeOf<ISparklineCellRendererParams>().toExtend<SparklineCellRendererUserParams>();
        expectTypeOf<keyof DetailCellRendererUserParams>().toEqualTypeOf<
            OwnKeys<IDetailCellRendererParams, ICellRendererParams>
        >();
        expectTypeOf<IDetailCellRendererParams<Athlete, Medal>>().toExtend<
            DetailCellRendererUserParams<Athlete, Medal>
        >();
        expectTypeOf<RequiredKeys<DetailCellRendererUserParams>>().toEqualTypeOf<
            'detailGridOptions' | 'getDetailRowData'
        >();
    });

    it('leave the existing renderer interfaces unchanged', () => {
        expectTypeOf<OwnKeys<ICheckboxCellRendererParams, ICellRendererParams>>().toEqualTypeOf<'disabled'>();
        expectTypeOf<RequiredKeys<ICheckboxCellRendererParams>>().toEqualTypeOf<RequiredKeys<ICellRendererParams>>();
        expectTypeOf<ICheckboxCellRendererParams>().toExtend<ICellRendererParams<any, boolean>>();

        expectTypeOf<OwnKeys<ISparklineCellRendererParams, ICellRendererParams>>().toEqualTypeOf<
            'sparklineOptions' | 'createSparkline'
        >();
        expectTypeOf<RequiredKeys<ISparklineCellRendererParams>>().toEqualTypeOf<RequiredKeys<ICellRendererParams>>();
        expectTypeOf<ISparklineCellRendererParams>().toExtend<ICellRendererParams>();

        expectTypeOf<OwnKeys<IDetailCellRendererParams, ICellRendererParams>>().toEqualTypeOf<
            'detailGridOptions' | 'getDetailRowData' | 'refreshStrategy' | 'template' | 'getFindMatches'
        >();
        expectTypeOf<RequiredKeys<IDetailCellRendererParams>>().toEqualTypeOf<
            | RequiredKeys<ICellRendererParams>
            | 'detailGridOptions'
            | 'getDetailRowData'
            | 'refreshStrategy'
            | 'template'
            | 'pinned'
        >();
        expectTypeOf<IDetailCellRendererParams>().toExtend<ICellRendererParams>();
        expectTypeOf<IDetailCellRendererParams['pinned']>().toEqualTypeOf<'left' | 'right' | null | undefined>();
        expectTypeOf<IDetailCellRendererParams['refreshStrategy']>().toEqualTypeOf<'rows' | 'everything' | 'nothing'>();
    });
});

describe('provided floating filter and header user params types', () => {
    type FloatingFilterUserKeys = 'filterPlaceholder' | 'browserAutoComplete';
    type FloatingFilterOwnKeys =
        | 'column'
        | 'showParentFilter'
        | 'filterParams'
        | 'filterPlaceholder'
        | 'currentParentModel'
        | 'parentFilterInstance';
    type HeaderUserKeys = 'template' | 'innerHeaderComponent' | 'innerHeaderComponentParams';
    type HeaderGroupUserKeys = 'innerHeaderGroupComponent' | 'innerHeaderGroupComponentParams';
    const InnerHeader = class {};

    it('accept every user option and an empty object', () => {
        accept<TextInputFloatingFilterUserParams>({ filterPlaceholder: 'Search...', browserAutoComplete: false });
        accept<TextFloatingFilterUserParams>({ filterPlaceholder: true, browserAutoComplete: 'off' });
        accept<NumberFloatingFilterUserParams>({ filterPlaceholder: 'Min', browserAutoComplete: true });
        accept<BigIntFloatingFilterUserParams>({ filterPlaceholder: true, browserAutoComplete: 'off' });
        accept<HeaderUserParams>({
            template: '<div class="ag-cell-label-container"></div>',
            innerHeaderComponent: InnerHeader,
            innerHeaderComponentParams: { prefix: 'A' },
        });
        accept<HeaderGroupUserParams>({
            innerHeaderGroupComponent: InnerHeader,
            innerHeaderGroupComponentParams: { prefix: 'G' },
        });

        accept<TextInputFloatingFilterUserParams>({});
        accept<TextFloatingFilterUserParams>({});
        accept<NumberFloatingFilterUserParams>({});
        accept<BigIntFloatingFilterUserParams>({});
        accept<HeaderUserParams>({});
        accept<HeaderGroupUserParams>({});
    });

    it('reject grid-supplied fields', () => {
        accept<TextFloatingFilterUserParams>({
            // @ts-expect-error -- grid-supplied field, not a user option
            filterParams: null!,
        });
        accept<TextInputFloatingFilterUserParams>({
            // @ts-expect-error -- grid-supplied field, not a user option
            column: null!,
        });
        accept<NumberFloatingFilterUserParams>({
            // @ts-expect-error -- grid-supplied field, not a user option
            currentParentModel: () => null,
        });
        accept<BigIntFloatingFilterUserParams>({
            // @ts-expect-error -- grid-supplied field, not a user option
            parentFilterInstance: () => {},
        });
        accept<NumberFloatingFilterUserParams>({
            // @ts-expect-error -- grid-supplied field, not a user option
            api: null!,
        });
        accept<HeaderUserParams>({
            // @ts-expect-error -- grid-supplied field, not a user option
            column: null!,
        });
        accept<HeaderUserParams>({
            // @ts-expect-error -- grid-supplied field, not a user option
            displayName: 'Athlete',
        });
        accept<HeaderGroupUserParams>({
            // @ts-expect-error -- grid-supplied field, not a user option
            columnGroup: null!,
        });
        accept<HeaderGroupUserParams>({
            // @ts-expect-error -- grid-supplied field, not a user option
            displayName: 'Medals',
        });
    });

    it('hold the same options as the existing floating filter and header interfaces', () => {
        expectTypeOf<keyof TextInputFloatingFilterUserParams>().toEqualTypeOf<FloatingFilterUserKeys>();
        expectTypeOf<keyof TextFloatingFilterUserParams>().toEqualTypeOf<FloatingFilterUserKeys>();
        expectTypeOf<keyof NumberFloatingFilterUserParams>().toEqualTypeOf<FloatingFilterUserKeys>();
        expectTypeOf<keyof BigIntFloatingFilterUserParams>().toEqualTypeOf<FloatingFilterUserKeys>();
        expectTypeOf<ITextFloatingFilterParams>().toExtend<TextFloatingFilterUserParams>();
        expectTypeOf<INumberFloatingFilterParams>().toExtend<NumberFloatingFilterUserParams>();
        expectTypeOf<IBigIntFloatingFilterParams>().toExtend<BigIntFloatingFilterUserParams>();

        expectTypeOf<keyof HeaderUserParams>().toEqualTypeOf<HeaderUserKeys>();
        expectTypeOf<IHeaderParams>().toExtend<HeaderUserParams>();
        expectTypeOf<keyof HeaderGroupUserParams>().toEqualTypeOf<HeaderGroupUserKeys>();
        expectTypeOf<IHeaderGroupParams>().toExtend<HeaderGroupUserParams>();
    });

    it('leave the existing floating filter and header interfaces unchanged', () => {
        expectTypeOf<OwnKeys<IFloatingFilterParams, AgGridCommon<any, any>>>().toEqualTypeOf<FloatingFilterOwnKeys>();
        expectTypeOf<RequiredKeys<IFloatingFilterParams>>().toEqualTypeOf<
            RequiredKeys<AgGridCommon<any, any>> | Exclude<FloatingFilterOwnKeys, 'filterPlaceholder'>
        >();
        expectTypeOf<
            OwnKeys<ITextFloatingFilterParams, IFloatingFilterParams>
        >().toEqualTypeOf<'browserAutoComplete'>();
        expectTypeOf<
            OwnKeys<INumberFloatingFilterParams, IFloatingFilterParams>
        >().toEqualTypeOf<'browserAutoComplete'>();
        expectTypeOf<
            OwnKeys<IBigIntFloatingFilterParams, IFloatingFilterParams>
        >().toEqualTypeOf<'browserAutoComplete'>();
        expectTypeOf<RequiredKeys<ITextFloatingFilterParams>>().toEqualTypeOf<RequiredKeys<IFloatingFilterParams>>();
        expectTypeOf<RequiredKeys<INumberFloatingFilterParams>>().toEqualTypeOf<RequiredKeys<IFloatingFilterParams>>();
        expectTypeOf<RequiredKeys<IBigIntFloatingFilterParams>>().toEqualTypeOf<RequiredKeys<IFloatingFilterParams>>();
        expectTypeOf<ITextFloatingFilterParams>().toExtend<IFloatingFilterParams<TextFilter | NumberFilter>>();
        expectTypeOf<INumberFloatingFilterParams>().toExtend<IFloatingFilterParams<TextFilter | NumberFilter>>();
        expectTypeOf<IBigIntFloatingFilterParams>().toExtend<IFloatingFilterParams<TextFilter | NumberFilter>>();

        expectTypeOf<OwnKeys<IHeaderParams, AgGridCommon<any, any>>>().toEqualTypeOf<
            | 'column'
            | 'displayName'
            | 'enableSorting'
            | 'enableMenu'
            | 'enableFilterButton'
            | 'enableFilterIcon'
            | 'showColumnMenu'
            | 'showColumnMenuAfterMouseClick'
            | 'showFilter'
            | 'progressSort'
            | 'setSort'
            | 'eGridHeader'
            | 'setTooltip'
            | HeaderUserKeys
        >();
        expectTypeOf<RequiredKeys<IHeaderParams>>().toEqualTypeOf<
            | RequiredKeys<AgGridCommon<any, any>>
            | Exclude<OwnKeys<IHeaderParams, AgGridCommon<any, any>>, HeaderUserKeys>
        >();
        expectTypeOf<IHeaderParams>().toExtend<AgGridCommon<any, any>>();

        expectTypeOf<OwnKeys<IHeaderGroupParams, AgGridCommon<any, any>>>().toEqualTypeOf<
            | 'columnGroup'
            | 'displayName'
            | 'setExpanded'
            | 'setTooltip'
            | 'showColumnMenu'
            | 'showColumnMenuAfterMouseClick'
            | 'eGridHeader'
            | HeaderGroupUserKeys
        >();
        expectTypeOf<RequiredKeys<IHeaderGroupParams>>().toEqualTypeOf<
            | RequiredKeys<AgGridCommon<any, any>>
            | Exclude<OwnKeys<IHeaderGroupParams, AgGridCommon<any, any>>, HeaderGroupUserKeys>
        >();
        expectTypeOf<IHeaderGroupParams>().toExtend<AgGridCommon<any, any>>();
    });
});

describe('user params types for the existing user-only interfaces', () => {
    type Row = { id: string };
    type Ctx = { locale: string };

    it('accept every user option and an empty object', () => {
        accept<SelectCellEditorUserParams>({
            values: ['a'],
            valueListGap: 4,
            valueListMaxHeight: 100,
            valueListMaxWidth: '10em',
            getValidationErrors: validate,
        });
        accept<RichSelectCellEditorUserParams>({ values: ['a'], multiSelect: true, getValidationErrors: validate });
        accept<RichSelectCellEditorUserParams>({});
        accept<TextFilterUserParams>({ textMatcher: () => true, trimInput: true, buttons: ['apply'], debounceMs: 10 });
        accept<NumberFilterUserParams>({ numberParser: () => 1, filterInputType: 'number', inRangeInclusive: true });
        accept<BigIntFilterUserParams>({ bigintParser: () => 1n, includeBlanksInEquals: true });
        accept<DateFilterUserParams>({ browserDatePicker: true, includeTime: true, maxNumConditions: 2 });
        accept<SetFilterUserParams>({ values: ['a'], cellRenderer: 'x', cellRendererParams: { a: 1 }, treeList: true });
        accept<MultiFilterUserParams>({ filters: [{ filter: 'agTextColumnFilter' }], readOnly: true });
        accept<SelectableFilterUserParams>({
            filters: [{ filter: 'agSetColumnFilter' }, { filter: true, name: 'Default' }],
            defaultFilterIndex: 1,
            defaultFilterParams: { buttons: ['apply'] },
        });
        accept<SelectableFilterUserParams>({});
        accept<GroupCellRendererUserParams>({ suppressCount: true, checkbox: true, innerRenderer: 'x' });
        accept<AggregationStatusPanelUserParams>({});
        accept<AggregationStatusPanelUserParams>({ aggFuncs: ['sum'], valueFormatter: () => '' });
        accept<ColumnsToolPanelUserParams>({ suppressValues: true, columnLabelRenderer: 'x', buttons: ['apply'] });
        accept<FiltersToolPanelUserParams>({});
        accept<NewFiltersToolPanelUserParams>({ buttons: ['apply'] });
        accept<ColumnSelectionPanelUserParams>({ suppressColumnFilter: true });
        accept<InputToolbarItemUserParams>({ browserAutoComplete: false });
        accept<MenuToolbarItemUserParams>({ menuItems: ['copy'] });
        accept<ProvidedFilterUserParams>({ closeOnApply: true });
        accept<SimpleFilterUserParams>({ defaultJoinOperator: 'OR' });
        accept<ScalarFilterUserParams>({ includeBlanksInRange: true });
        accept<ProvidedStatusPanelUserParams>({ valueFormatter: () => '' });

        accept<GroupCellRendererUserParams>({
            // @ts-expect-error -- grid-supplied field, not a user option
            fullWidth: true,
        });
        accept<TextFilterUserParams>({
            // @ts-expect-error -- grid-supplied field, not a user option
            column: null!,
        });
    });

    it('hold the same options as the existing interfaces', () => {
        expectTypeOf<keyof SelectCellEditorUserParams>().toEqualTypeOf<
            keyof ISelectCellEditorParams | 'getValidationErrors'
        >();
        expectTypeOf<keyof RichSelectCellEditorUserParams>().toEqualTypeOf<
            keyof IRichCellEditorParams | 'getValidationErrors'
        >();
        expectTypeOf<keyof ProvidedFilterUserParams>().toEqualTypeOf<keyof IProvidedFilterParams>();
        expectTypeOf<keyof SimpleFilterUserParams>().toEqualTypeOf<keyof ISimpleFilterParams>();
        expectTypeOf<keyof ScalarFilterUserParams>().toEqualTypeOf<keyof IScalarFilterParams>();
        expectTypeOf<keyof TextFilterUserParams>().toEqualTypeOf<keyof ITextFilterParams>();
        expectTypeOf<keyof NumberFilterUserParams>().toEqualTypeOf<keyof INumberFilterParams>();
        expectTypeOf<keyof BigIntFilterUserParams>().toEqualTypeOf<keyof IBigIntFilterParams>();
        expectTypeOf<keyof DateFilterUserParams>().toEqualTypeOf<keyof IDateFilterParams>();
        expectTypeOf<keyof SetFilterUserParams>().toEqualTypeOf<keyof ISetFilterParams | 'cellRendererParams'>();
        expectTypeOf<keyof MultiFilterUserParams>().toEqualTypeOf<keyof IMultiFilterParams>();
        expectTypeOf<keyof SelectableFilterUserParams>().toEqualTypeOf<keyof SelectableFilterParams>();
        expectTypeOf<keyof GroupCellRendererUserParams>().toEqualTypeOf<keyof IGroupCellRendererParams>();
        expectTypeOf<keyof ProvidedStatusPanelUserParams>().toEqualTypeOf<keyof IProvidedStatusPanelParams>();
        expectTypeOf<keyof AggregationStatusPanelUserParams>().toEqualTypeOf<keyof IAggregationStatusPanelParams>();
        expectTypeOf<keyof ColumnSelectionPanelUserParams>().toEqualTypeOf<keyof IColumnSelectionPanelParams>();
        expectTypeOf<keyof ColumnsToolPanelUserParams>().toEqualTypeOf<keyof IToolPanelColumnCompParams>();
        expectTypeOf<keyof FiltersToolPanelUserParams>().toEqualTypeOf<keyof IToolPanelFiltersCompParams>();
        expectTypeOf<keyof NewFiltersToolPanelUserParams>().toEqualTypeOf<keyof IToolPanelNewFiltersCompParams>();
        expectTypeOf<keyof InputToolbarItemUserParams>().toEqualTypeOf<keyof IInputToolbarItemParams>();
        expectTypeOf<keyof MenuToolbarItemUserParams>().toEqualTypeOf<keyof ToolbarMenuItemParams>();

        expectTypeOf<ISelectCellEditorParams>().toExtend<SelectCellEditorUserParams>();
        expectTypeOf<IRichCellEditorParams>().toExtend<RichSelectCellEditorUserParams>();
        expectTypeOf<ITextFilterParams>().toExtend<TextFilterUserParams>();
        expectTypeOf<INumberFilterParams>().toExtend<NumberFilterUserParams>();
        expectTypeOf<IBigIntFilterParams>().toExtend<BigIntFilterUserParams>();
        expectTypeOf<IDateFilterParams>().toExtend<DateFilterUserParams>();
        expectTypeOf<ISetFilterParams>().toExtend<SetFilterUserParams>();
        expectTypeOf<IMultiFilterParams>().toExtend<MultiFilterUserParams>();
        expectTypeOf<SelectableFilterParams>().toExtend<SelectableFilterUserParams>();
        expectTypeOf<IGroupCellRendererParams>().toExtend<GroupCellRendererUserParams>();
    });

    it('correct what the existing interfaces get wrong', () => {
        expectTypeOf<RequiredKeys<IAggregationStatusPanelParams>>().toEqualTypeOf<'aggFuncs'>();
        expectTypeOf<RequiredKeys<AggregationStatusPanelUserParams>>().toEqualTypeOf<never>();
        expectTypeOf<RequiredKeys<IToolPanelFiltersCompParams>>().toEqualTypeOf<
            'suppressExpandAll' | 'suppressFilterSearch' | 'suppressSyncLayoutWithGrid'
        >();
        expectTypeOf<RequiredKeys<FiltersToolPanelUserParams>>().toEqualTypeOf<never>();

        expectTypeOf<
            ValidationParams<RichSelectCellEditorUserParams<Row, string, number, Ctx>>['value']
        >().toEqualTypeOf<number | null | undefined>();
        expectTypeOf<
            ValidationParams<RichSelectCellEditorUserParams<Row, string, number, Ctx>>['cellEditorParams']['context']
        >().toEqualTypeOf<Ctx>();
        expectTypeOf<
            ValidationParams<SelectCellEditorUserParams<Row, string, Ctx>>['cellEditorParams']['data']
        >().toEqualTypeOf<Row>();
    });
});
