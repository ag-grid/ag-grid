import type { _IBryntumRecord, _IBryntumStore } from 'ag-grid-community';

export interface TestRecord extends _IBryntumRecord {
    id: number;
    name: string;
}

type Listeners = Record<string, (event: any) => void>;

/** The events API of a Bryntum store which the grid module uses, without the Bryntum library. */
export class FakeBryntumStore implements _IBryntumStore {
    public records: TestRecord[];
    private readonly attached = new Set<Listeners>();

    constructor(records: TestRecord[]) {
        this.records = records;
    }

    public get listenerCount(): number {
        return this.attached.size;
    }

    public ion(listeners: Listeners): () => void {
        this.attached.add(listeners);
        return () => this.attached.delete(listeners);
    }

    public includes(record: _IBryntumRecord): boolean {
        return this.records.includes(record as TestRecord);
    }

    public indexOf(record: _IBryntumRecord): number {
        return this.records.indexOf(record as TestRecord);
    }

    public add(record: TestRecord): void {
        this.records = [...this.records, record];
        this.emit('add', { records: [record] });
    }

    public remove(id: number): void {
        const removed = this.records.filter((record) => record.id === id);
        this.records = this.records.filter((record) => record.id !== id);
        this.emit('remove', { records: removed });
    }

    public rename(id: number, name: string): void {
        const record = this.records.find((r) => r.id === id)!;
        record.name = name;
        this.emit('update', { record });
    }

    private emit(event: string, payload: object): void {
        this.attached.forEach((listeners) => listeners[event]?.(payload));
    }
}
