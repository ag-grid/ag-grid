import type {
    AgGridCommon,
    BigIntFloatingFilterUserParams,
    CheckboxCellEditorUserParams,
    CheckboxCellRendererUserParams,
    DateCellEditorUserParams,
    DateStringCellEditorUserParams,
    DetailCellRendererUserParams,
    FormulaCellEditorUserParams,
    HeaderGroupUserParams,
    HeaderUserParams,
    IBigIntFloatingFilterParams,
    ICellEditorParams,
    ICellRendererParams,
    ICheckboxCellRendererParams,
    IDateCellEditorParams,
    IDateStringCellEditorParams,
    IDetailCellRendererParams,
    IFloatingFilterParams,
    IFormulaCellEditorParams,
    IHeaderGroupParams,
    IHeaderParams,
    ILargeTextEditorParams,
    INumberCellEditorParams,
    INumberFloatingFilterParams,
    IRichCellEditorParams,
    ISelectCellEditorParams,
    ISparklineCellRendererParams,
    ITextCellEditorParams,
    ITextFloatingFilterParams,
    LargeTextEditorUserParams,
    NumberCellEditorUserParams,
    NumberFilter,
    NumberFloatingFilterUserParams,
    RichCellEditorParams,
    SparklineCellRendererUserParams,
    TextCellEditorUserParams,
    TextFilter,
    TextFloatingFilterUserParams,
    TextInputFloatingFilterUserParams,
} from 'ag-grid-community';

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
        accept<LargeTextEditorUserParams>({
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
        accept<LargeTextEditorUserParams>({});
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
        accept<LargeTextEditorUserParams>({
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
        expectTypeOf<keyof LargeTextEditorUserParams>().toEqualTypeOf<
            OwnKeys<ILargeTextEditorParams, ICellEditorParams> | 'getValidationErrors'
        >();
        expectTypeOf<ILargeTextEditorParams>().toExtend<LargeTextEditorUserParams>();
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

    it('add getValidationErrors to the rich select and select params', () => {
        type Row = { id: string };
        type Ctx = { locale: string };
        accept<IRichCellEditorParams<any, string, string>>({ values: ['a'], getValidationErrors: validate });
        accept<ISelectCellEditorParams<string>>({ values: ['a'], getValidationErrors: validate });

        expectTypeOf<keyof IRichCellEditorParams>().toEqualTypeOf<RichKeys | 'getValidationErrors'>();
        expectTypeOf<keyof ISelectCellEditorParams>().toEqualTypeOf<SelectKeys | 'getValidationErrors'>();

        expectTypeOf<
            ValidationParams<RichCellEditorParams<Row, string, Ctx>>['cellEditorParams']['context']
        >().toEqualTypeOf<Ctx>();
        expectTypeOf<ValidationParams<RichCellEditorParams<Row, string, Ctx>>['value']>().toEqualTypeOf<
            string | null | undefined
        >();
        expectTypeOf<
            ValidationParams<ISelectCellEditorParams<string, Row, Ctx>>['cellEditorParams']['context']
        >().toEqualTypeOf<Ctx>();
        expectTypeOf<
            ValidationParams<ISelectCellEditorParams<string, Row, Ctx>>['cellEditorParams']['data']
        >().toEqualTypeOf<Row>();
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
