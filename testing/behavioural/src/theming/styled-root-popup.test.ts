import { waitFor } from '@testing-library/dom';
import { ALL_SEVERITIES, TestGridsManager } from 'ag-test-utils';

import { ClientSideRowModelModule, CustomEditorModule, enableDevValidations, getGridElement } from 'ag-grid-community';
import { ColumnMenuModule } from 'ag-grid-enterprise';

const PROBE_TAG = 'ag-test-styled-root-connect-probe';
const PROBE_CONNECTED = 'probe-connected';

// A tag can be defined only once per window, and a test worker keeps its window across files.
if (!customElements.get(PROBE_TAG)) {
    customElements.define(
        PROBE_TAG,
        class extends HTMLElement {
            public connectedCallback(): void {
                this.dispatchEvent(new Event(PROBE_CONNECTED));
            }
        }
    );
}

/** The class names of the styled roots around `element`, innermost first. */
function styledRootClassNames(element: Element): string[] {
    const classNames: string[] = [];
    for (let root = element.closest('.ag-styled-root'); root; root = root.parentElement!.closest('.ag-styled-root')) {
        classNames.push(root.className);
    }
    return classNames;
}

const LEGACY_THEME_DEPRECATED = "`theme: 'legacy'` is deprecated";

/** Keeps the test's console warnings off the output; the returned function lists the texts of those numbered `id`. */
function captureWarnings(): (id: number) => string[] {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    onTestFinished(() => warnSpy.mockRestore());
    return (id) => warnSpy.mock.calls.map((args) => args.join(' ')).filter((text) => text.includes(`warning #${id} `));
}

describe('styled root of a popup outside the grid', () => {
    const gridMgr = new TestGridsManager({ modules: [ClientSideRowModelModule, CustomEditorModule] });

    afterEach(() => {
        gridMgr.reset();
    });

    test('a custom element in a popup editor sees its theme and direction classes when it connects', async () => {
        const eProbe = document.createElement(PROBE_TAG);
        const classNamesAtConnect: string[][] = [];
        eProbe.addEventListener(PROBE_CONNECTED, () => classNamesAtConnect.push(styledRootClassNames(eProbe)));
        const api = await gridMgr.createGridAndWait('myGrid', {
            enableRtl: true,
            popupParent: document.body,
            columnDefs: [
                {
                    field: 'a',
                    editable: true,
                    cellEditor: class {
                        public init(): void {}
                        public getGui(): HTMLElement {
                            return eProbe;
                        }
                        public getValue(): number {
                            return 1;
                        }
                        public isPopup(): boolean {
                            return true;
                        }
                    },
                },
            ],
            rowData: [{ a: 1 }],
        });

        api.startEditingCell({ rowIndex: 0, colKey: 'a' });
        await waitFor(() => expect(eProbe.isConnected).toBe(true));

        const classNames = styledRootClassNames(eProbe);
        const [direction, theme] = classNames;
        expect(direction.split(' ')).toContain('ag-rtl');
        // the theme the grid's own middle styled root applies
        expect(theme).toBe(getGridElement(api)!.firstElementChild!.className);
        expect(theme).toMatch(/ ag-theme-params-\d+/);
        expect(classNamesAtConnect).toEqual([classNames]);
    });
});

describe('styled root legacy theme classes on popups', () => {
    const gridMgr = new TestGridsManager({ modules: [ColumnMenuModule] });
    let eGridDiv: HTMLElement;

    beforeEach(() => {
        // suppress the deprecation warning that theme: 'legacy' logs
        enableDevValidations({ throwOn: ALL_SEVERITIES, suppress: [306] });
        eGridDiv = document.createElement('div');
        eGridDiv.className = 'ag-theme-sas';
        document.body.appendChild(eGridDiv);
    });

    afterEach(() => {
        gridMgr.reset();
        eGridDiv.remove();
    });

    test('copies the theme class to a popup styled root but not the grid root styled root', async () => {
        const warned = captureWarnings();
        const api = await gridMgr.createGridAndWait(eGridDiv, {
            theme: 'legacy',
            columnDefs: [{ field: 'make' }],
            rowData: [{ make: 'Tesla' }],
        });

        // the grid's own styled root inherits the theme from eGridDiv, so must not re-apply it
        expect(document.querySelector('.ag-styled-root.ag-theme-sas')).toBeNull();

        // popups can be mounted outside the themed element, so their styled root copies the class
        api.showColumnMenu('make');
        const menu = await waitFor(() => {
            const el = document.querySelector('.ag-menu');
            if (!el) {
                throw new Error('Column menu not shown');
            }
            return el;
        });
        expect(menu.closest('.ag-styled-root.ag-theme-sas')).not.toBeNull();
        expect(warned(306)).toEqual([expect.stringContaining(LEGACY_THEME_DEPRECATED)]);
    });

    test('updates the popup styled root when the theme class on an ancestor changes', async () => {
        captureWarnings();
        const api = await gridMgr.createGridAndWait(eGridDiv, {
            theme: 'legacy',
            columnDefs: [{ field: 'make' }],
            rowData: [{ make: 'Tesla' }],
        });
        api.showColumnMenu('make');
        const menu = await waitFor(() => {
            const el = document.querySelector('.ag-menu');
            if (!el) {
                throw new Error('Column menu not shown');
            }
            return el;
        });

        eGridDiv.className = 'ag-theme-sas-dark';

        await waitFor(() => expect(menu.closest('.ag-styled-root.ag-theme-sas-dark')).not.toBeNull());
        expect(menu.closest('.ag-styled-root.ag-theme-sas')).toBeNull();
    });
});
