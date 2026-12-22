export class WorkbookError extends Error {
    public constructor(
        public readonly reason: 'sheetData' | 'sheetSelection' | 'state' | 'empty' | 'pivot' | 'pivotData',
        public readonly state?: string
    ) {
        super(state ? `${reason}:${state}` : reason);
    }
}

export class ZipEncodingError extends Error {
    public constructor(public readonly point: number) {
        super('zipEncoding');
    }
}
