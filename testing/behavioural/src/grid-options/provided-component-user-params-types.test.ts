import type {
    CheckboxCellEditorUserParams,
    DateCellEditorUserParams,
    DateStringCellEditorUserParams,
    FormulaCellEditorUserParams,
    ICellEditorParams,
    IDateCellEditorParams,
    IDateStringCellEditorParams,
    IFormulaCellEditorParams,
    ILargeTextEditorParams,
    INumberCellEditorParams,
    IRichCellEditorParams,
    ISelectCellEditorParams,
    ITextCellEditorParams,
    LargeTextEditorUserParams,
    NumberCellEditorUserParams,
    RichCellEditorParams,
    TextCellEditorUserParams,
} from 'ag-grid-community';

const accept = <T>(value: T): T => value;

type RequiredKeys<T> = { [K in keyof T]-?: {} extends Pick<T, K> ? never : K }[keyof T];
type OwnKeys<T, TBase> = Exclude<keyof T, keyof TBase>;

const validate = () => null;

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

    it('add getValidationErrors to the rich select and select params', () => {
        accept<IRichCellEditorParams<any, string, string>>({ values: ['a'], getValidationErrors: validate });
        accept<ISelectCellEditorParams<string>>({ values: ['a'], getValidationErrors: validate });

        expectTypeOf<RichCellEditorParams<any, string, any>['getValidationErrors']>().toEqualTypeOf<
            ICellEditorParams<any, string, any>['getValidationErrors']
        >();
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
        expectTypeOf<keyof IRichCellEditorParams>().toEqualTypeOf<RichKeys | 'getValidationErrors'>();
        expectTypeOf<RequiredKeys<IRichCellEditorParams>>().toEqualTypeOf<never>();
        expectTypeOf<keyof RichCellEditorParams>().toEqualTypeOf<
            RichKeys | Exclude<keyof ICellEditorParams, 'parseValue' | 'formatValue'>
        >();

        expectTypeOf<keyof ISelectCellEditorParams>().toEqualTypeOf<
            'values' | 'valueListGap' | 'valueListMaxHeight' | 'valueListMaxWidth' | 'getValidationErrors'
        >();
        expectTypeOf<RequiredKeys<ISelectCellEditorParams>>().toEqualTypeOf<'values'>();
    });
});
