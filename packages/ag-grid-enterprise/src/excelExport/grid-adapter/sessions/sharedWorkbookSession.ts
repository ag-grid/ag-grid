import type { ExcelFactoryMode } from 'ag-grid-community';

import { Workbook } from '../../core/workbook';
import type { ExcelSession } from '../gridAdapterTypes';

class SharedWorkbookSession implements ExcelSession<void, void, Workbook> {
    private workbook: Workbook | undefined;
    private mode: ExcelFactoryMode = 'SINGLE_SHEET';

    public prepare(): Workbook {
        if (!this.workbook) {
            this.workbook = new Workbook((owner) => this.finish(owner));
            this.mode = 'MULTI_SHEET';
        }
        return this.workbook;
    }

    public finish(owner: Workbook): void {
        if (this.workbook !== owner) {
            return;
        }
        this.workbook = undefined;
        this.mode = 'SINGLE_SHEET';
    }

    /** Allows single-sheet exports after a failure while keeping any prepared sheets available for retry. */
    public recover(owner: Workbook): void {
        if (this.workbook !== owner) {
            return;
        }
        if (!owner.getSheetCount()) {
            owner.dispose();
        } else {
            this.mode = 'SINGLE_SHEET';
        }
    }

    public setFactoryMode(mode: ExcelFactoryMode): void {
        if (mode === 'MULTI_SHEET') {
            this.prepare();
        }
        // the mode only controls the export guard. Switching modes does not discard sheets.
        this.mode = mode;
    }

    public getFactoryMode(): ExcelFactoryMode {
        return this.mode;
    }

    public isActive(): boolean {
        return this.workbook !== undefined;
    }
}

/** Shares the multi-sheet XML export session across Grid instances. */
export const sharedWorkbookSession = /* #__PURE__ */ new SharedWorkbookSession();
