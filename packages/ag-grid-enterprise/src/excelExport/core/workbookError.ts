// Document-level failures are translated to registered diagnostics by the Grid adapter.
export class WorkbookError extends Error {
    public constructor(
        public readonly reason: 'sheetData' | 'sheetSelection' | 'state' | 'empty',
        public readonly state?: string
    ) {
        super(state ? `${reason}:${state}` : reason);
    }
}
