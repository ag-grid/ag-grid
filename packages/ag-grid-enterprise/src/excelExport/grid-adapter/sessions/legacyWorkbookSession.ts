import type { ExcelFactoryMode } from 'ag-grid-community';

import { Workbook } from '../../core/workbook';
import type { ExcelSession } from './excelSession';

class LegacyWorkbookSession implements ExcelSession<void, void, Workbook> {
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
        if (this.workbook === owner) {
            this.workbook = undefined;
            this.mode = 'SINGLE_SHEET';
        }
    }

    public recover(owner: Workbook): void {
        if (this.workbook !== owner) {
            return;
        }
        if (!owner.getSheetCount()) {
            owner.dispose();
        } else {
            // Keep completed sheets available without blocking single-sheet exports.
            this.mode = 'SINGLE_SHEET';
        }
    }

    public setFactoryMode(mode: ExcelFactoryMode): void {
        if (mode === 'MULTI_SHEET') {
            this.prepare();
        }
        // The mode only controls the export guard. Switching modes does not discard sheets.
        this.mode = mode;
    }

    public getFactoryMode(): ExcelFactoryMode {
        return this.mode;
    }

    public isActive(): boolean {
        return this.workbook !== undefined;
    }
}

// Only the legacy XML API shares a session across Grid instances.
export const legacyWorkbookSession = /* #__PURE__ */ new LegacyWorkbookSession();
