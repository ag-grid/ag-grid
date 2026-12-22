import { fireEvent } from '@testing-library/dom';
import { getVisibleTooltips } from 'ag-test-utils';

import type { ColDef, GridOptions } from 'ag-grid-community';

/** The columns of the show-mode table, by `colId`; each displays 'Displayed value'. */
export const SHOW_MODE_COLUMN_DEFS: (ColDef & { colId: string })[] = [
    { colId: 'automatic' },
    { colId: 'same', tooltip: true, headerTooltip: true },
    { colId: 'different', tooltip: 'Additional information', headerTooltip: 'Additional information' },
    { colId: 'disabled', tooltip: false, headerTooltip: false },
    { colId: 'empty', tooltip: () => null, headerTooltip: () => null },
    { colId: 'legacy', tooltipField: 'value', headerTooltipValueGetter: (params) => params.value },
];

export const SHOW_MODE_DEFAULT_COL_DEF: ColDef = { field: 'value', headerName: 'Displayed value' };

/** The columns whose cell and header show a tooltip, per show mode and whether their text is truncated. */
export const SHOW_MODE_CASES: { mode: GridOptions['tooltipShowMode']; truncated: boolean; visible: string[] }[] = [
    { mode: 'auto', truncated: false, visible: ['different'] },
    { mode: 'auto', truncated: true, visible: ['automatic', 'same', 'different', 'legacy'] },
    { mode: 'standard', truncated: false, visible: ['same', 'different', 'legacy'] },
    { mode: 'standard', truncated: true, visible: ['same', 'different', 'legacy'] },
    { mode: 'whenTruncated', truncated: false, visible: [] },
    { mode: 'whenTruncated', truncated: true, visible: ['same', 'different', 'legacy'] },
    { mode: 'whenDifferent', truncated: false, visible: ['different'] },
    { mode: 'whenDifferent', truncated: true, visible: ['different'] },
];

export const TRUNCATED_NAME = 'A very long name that is truncated';

/** Show mode and tooltip of a cell showing `TRUNCATED_NAME` whose tooltip closes once its value is 'Bob'. */
export const FITTING_VALUE_CASES = [
    ['whenTruncated', 'Help'],
    ['auto', 'Bob'],
    ['auto', undefined],
    ['whenDifferent', 'Bob'],
] as const;

export function setTruncated(element: HTMLElement, truncated: boolean): void {
    vi.spyOn(element, 'clientWidth', 'get').mockReturnValue(100);
    vi.spyOn(element, 'scrollWidth', 'get').mockReturnValue(truncated ? 200 : 80);
    vi.spyOn(element, 'clientHeight', 'get').mockReturnValue(20);
    vi.spyOn(element, 'scrollHeight', 'get').mockReturnValue(20);
}

/** Measures `element` 100px wide, its text 10px a character, so a short value fits. */
export function measureByText(element: HTMLElement): void {
    vi.spyOn(element, 'clientWidth', 'get').mockReturnValue(100);
    vi.spyOn(element, 'scrollWidth', 'get').mockImplementation(() => element.textContent!.length * 10);
}

/** The element holding a cell's text. */
export function getCellTextElement(cell: HTMLElement): HTMLElement {
    return cell.classList.contains('ag-cell-value') ? cell : cell.querySelector<HTMLElement>('.ag-cell-value')!;
}

/** Hovers `source` on a fake clock and checks it shows `expected`, or nothing, then leaves it. */
export async function checkShowModeTooltip(source: HTMLElement, native: boolean, expected?: string): Promise<void> {
    fireEvent.mouseEnter(source);
    await vi.advanceTimersByTimeAsync(1);
    if (native) {
        expect(source.getAttribute('title') || undefined).toBe(expected);
    } else {
        expect(getVisibleTooltips().map((element) => element.textContent)).toEqual(expected ? [expected] : []);
    }
    fireEvent.mouseLeave(source);
    await vi.advanceTimersByTimeAsync(1000);
}
