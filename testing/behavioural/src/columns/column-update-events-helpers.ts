import { asyncSetTimeout } from 'ag-test-utils';

import type { AgEventType, GridApi } from 'ag-grid-community';

/** The grid API's listener registration, typed for the internal events too, which the grid raises the same way. */
export interface AnyEventApi {
    addEventListener(eventType: AgEventType, listener: () => void): void;
}

export const EVERYTHING_CHANGED_DEPRECATED = '`columnEverythingChanged` is deprecated';

/** Keeps the test's console warnings off the output; the returned function lists the texts of those numbered `id`. */
export function captureWarnings(): (id: number) => string[] {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    onTestFinished(() => warnSpy.mockRestore());
    return (id) => warnSpy.mock.calls.map((args) => args.join(' ')).filter((text) => text.includes(`warning #${id} `));
}

export const settle = async () => {
    await asyncSetTimeout(0);
    await asyncSetTimeout(0);
};

/** Each displayed row, top to bottom, as its level and its group key or its row id. */
export const displayedTree = (api: GridApi) => {
    const rows: string[] = [];
    for (let i = 0; i < api.getDisplayedRowCount(); ++i) {
        const node = api.getDisplayedRowAtIndex(i)!;
        rows.push(`${node.level} ${node.group ? node.key : node.data.id}`);
    }
    return rows;
};
