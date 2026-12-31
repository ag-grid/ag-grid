import type { AgBeanCollection, BaseEvents, BaseProperties, IPropertiesService } from 'ag-stack';
import { AgContext } from 'ag-stack';

import type { AgRichSelectParams } from 'ag-grid-community';

import type { AgRichSelectCallbacks } from './agRichSelect';
import { AgRichSelect } from './agRichSelect';

type TestProperties = IPropertiesService<BaseProperties>;
type TestBeans = AgBeanCollection<BaseProperties, BaseEvents, unknown, TestProperties>;
type TestRichSelect = AgRichSelect<TestBeans, BaseProperties, BaseEvents, unknown, TestProperties, string, string>;

function stubBean<T extends object>(name: string, members: T): T {
    return new Proxy(members, {
        get: (target, prop) => {
            if (prop in target || typeof prop === 'symbol' || prop === 'then') {
                return (target as any)[prop];
            }
            throw new Error(`${name}.${prop} is not stubbed`);
        },
    });
}

/** A bean collection holding only the services ag-stack declares: no grid beans such as `userCompFactory`. */
function createBeans(createIcon: () => Element | undefined): TestBeans {
    const popupParent = document.body;
    const context = new AgContext<any, any, any, any, any>({
        providedBeanInstances: {
            gos: stubBean('gos', {
                addPropertyEventListener: () => {},
                get: (key: string) => (key === 'tabIndex' ? 0 : undefined),
            }),
            eRootDiv: popupParent,
            environment: stubBean('environment', {
                getDefaultListItemHeight: () => 20,
                addGlobalCSS: () => {},
                isElementInThisInstance: () => true,
            }),
            eventSvc: stubBean('eventSvc', { __addEventListener: () => {} }),
            iconSvc: { createIconNoSpan: createIcon },
            ariaAnnounce: { announceValue: vi.fn(), cancelAnnouncement: vi.fn() },
            popupSvc: stubBean('popupSvc', {
                positionPopupByComponent: () => {},
                getPopupParent: () => popupParent,
                addPopup: ({ eChild }: { eChild: HTMLElement }) => {
                    popupParent.appendChild(eChild);
                    return { hideFunc: () => eChild.remove() };
                },
            }),
        },
        beanClasses: [],
        id: 'test',
    });
    return context.getBeans();
}

const CALLBACKS: AgRichSelectCallbacks<TestBeans> = {
    stopPropagationCallbacks: { isStopPropagation: () => false, stopPropagation: () => {} },
    logError: () => {},
};

function createRichSelect(
    params: Partial<AgRichSelectParams<string, string>> = {},
    createIcon: () => Element | undefined = () => document.createElement('span')
): {
    select: TestRichSelect;
    beans: TestBeans;
} {
    const beans = createBeans(createIcon);
    const select = beans.context.createBean(
        new AgRichSelect<TestBeans, BaseProperties, BaseEvents, unknown, TestProperties, string, string>(
            {
                pickerAriaLabelKey: 'ariaLabelRichSelectField',
                pickerAriaLabelValue: 'Rich Select Field',
                pickerType: 'ag-list',
                selectedTick: false,
                maxPickerHeight: 120,
                ...params,
            },
            CALLBACKS
        )
    );
    document.body.appendChild(select.getGui());
    return { select, beans };
}

const getRowLabels = (): string[] =>
    Array.from(document.body.querySelectorAll('.ag-rich-select-row'), (row) => row.textContent!.trim());

describe('AgRichSelect with a bean collection that has no grid services', () => {
    beforeEach(() => {
        // jsdom has no layout, and the virtual list renders only the rows its viewport height fits.
        vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(200);
    });

    afterEach(() => {
        vi.restoreAllMocks();
        document.body.innerHTML = '';
    });

    it('renders the value and opens the picker at maxPickerHeight', async () => {
        const { select } = createRichSelect({ valueList: ['Apple', 'Banana'], value: 'Banana' });

        expect(select.getGui().querySelector('.ag-picker-field-display')!.textContent).toBe('Banana');

        select.showPicker();

        const ePicker = document.body.querySelector<HTMLElement>('.ag-rich-select-list')!;
        expect(ePicker).not.toBeNull();
        expect(ePicker.style.maxHeight).toBe('120px');
        await vi.waitFor(() => expect(getRowLabels()).toEqual(['Apple', 'Banana']));
    });

    it('renders and opens the picker when the icon service provides no icons', async () => {
        const { select } = createRichSelect(
            { valueList: ['Apple', 'Banana'], value: 'Banana', selectedTick: true },
            () => undefined
        );

        expect(select.getGui().querySelector('.ag-picker-field-display')!.textContent).toBe('Banana');

        select.showPicker();
        await vi.waitFor(() => expect(getRowLabels()).toEqual(['Apple', 'Banana']));
    });

    it('renders a pill for each multi-select value', () => {
        const { select } = createRichSelect({ multiSelect: true, valueList: ['A', 'B'], value: ['A', 'B'] as any });

        const pills = Array.from(select.getGui().querySelectorAll<HTMLElement>('.ag-pill'));
        expect(pills.map((pill) => pill.textContent!.trim())).toEqual(['A', 'B']);
    });

    it('loads values from a promise', async () => {
        const { select } = createRichSelect();
        select.showPicker();

        select.setValueList({ valueList: Promise.resolve(['Late']), refresh: true });
        await vi.waitFor(() => expect(getRowLabels()).toEqual(['Late']));
    });

    it('loads values from a paged source', async () => {
        const { select } = createRichSelect();
        const loadValuesPage = vi.fn(({ startRow }: { startRow: number }) =>
            Promise.resolve({ values: [`row-${startRow}`, `row-${startRow + 1}`], lastRow: 2 })
        );
        select.setAsyncValuesSource({ source: { loadValuesPage, valuesPageSize: 2 } });
        select.showPicker();

        select.resetAsyncValues('');
        await vi.waitFor(() => expect(getRowLabels()).toEqual(['row-0', 'row-1']));
        expect(loadValuesPage).toHaveBeenCalledWith(expect.objectContaining({ startRow: 0, endRow: 2 }));
    });

    it('ignores a cellRenderer and renders the value as text', () => {
        const cellRenderer = vi.fn();
        const { select } = createRichSelect({ valueList: ['Apple'], value: 'Apple', cellRenderer } as any);

        expect(select.getGui().querySelector('.ag-picker-field-display')!.textContent).toBe('Apple');
        expect(cellRenderer).not.toHaveBeenCalled();
    });
});
