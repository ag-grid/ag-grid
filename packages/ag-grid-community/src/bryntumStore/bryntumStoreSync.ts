import type { GridApi } from '../api/gridApi';
import type { IRowNode } from '../interfaces/iRowNode';
import type { IBryntumRecord, IBryntumStore } from './iBryntumStore';

const defaultGetRowId = ({ data }: { data: IBryntumRecord }): string => String(data.id);
const isDataRecord = (record: IBryntumRecord): boolean => !record.isSpecialRow;

interface AddEvent {
    records: IBryntumRecord[];
    oldIndex?: number;
}

interface RemoveEvent {
    records: IBryntumRecord[];
    isMove?: boolean;
}

interface ReplaceEvent {
    records: [IBryntumRecord, IBryntumRecord][];
    all?: boolean;
}

interface CommitEvent {
    changes?: { modified?: Iterable<IBryntumRecord>; added?: Iterable<IBryntumRecord> };
}

/** Keeps the row data of one grid in step with a Bryntum store, as a Bryntum Grid reacts to its store. */
export class BryntumStoreSync {
    private suspendCount = 0;
    private readonly getRowId: (params: any) => string;
    private readonly detachers: (() => void)[];

    constructor(
        private readonly store: IBryntumStore,
        private readonly api: GridApi
    ) {
        // Project stores delay change events until calculated, their PreCommit events update the rows immediately
        const suffix = store.asyncEvents ? 'PreCommit' : '';

        this.getRowId = api.getGridOption('getRowId') ?? defaultGetRowId;

        const detachers = [
            store.ion({
                [`refresh${suffix}`]: this.reset.bind(this),
                [`add${suffix}`]: this.onAdd.bind(this),
                [`remove${suffix}`]: this.onRemove.bind(this),
                [`replace${suffix}`]: this.onReplace.bind(this),
                [`removeAll${suffix}`]: this.onRemoveAll.bind(this),
                [`move${suffix}`]: this.reset.bind(this),
                idChange: this.reset.bind(this),
                update: this.onUpdate.bind(this),
                commit: this.onCommit.bind(this),
                clearChanges: this.onClearChanges.bind(this),
                beforeRequest: this.onBeforeRequest.bind(this),
                afterRequest: this.onAfterRequest.bind(this),
                startApplyChangeset: this.suspend.bind(this),
                endApplyChangeset: this.resume.bind(this),
                beginDataUpdate: this.suspend.bind(this),
                endDataUpdate: this.resume.bind(this),
            }),
            store.masterStore?.ion({
                beforeRequest: this.onBeforeRequest.bind(this),
                afterRequest: this.onAfterRequest.bind(this),
            }),
            // A Scheduler or Gantt project writes calculated values without update events
            store.project?.ion?.({
                dataReady: this.onProjectDataReady.bind(this),
                startApplyChangeset: this.suspend.bind(this),
                endApplyChangeset: this.resume.bind(this),
                startApplyingRevision: this.suspend.bind(this),
                stopApplyingRevision: this.resume.bind(this),
            }),
        ];
        this.detachers = detachers.filter((detacher): detacher is () => void => !!detacher);

        // The store may have changed between building the grid options and the grid being ready
        this.reset();
    }

    public static getInitialRowData(store: IBryntumStore): IBryntumRecord[] {
        return store.records.filter(isDataRecord);
    }

    public static getDefaultRowId(params: { data: IBryntumRecord }): string {
        return defaultGetRowId(params);
    }

    public detach(): void {
        const { detachers } = this;
        for (let i = 0, len = detachers.length; i < len; ++i) {
            detachers[i]();
        }
        detachers.length = 0;
    }

    // Changes a transaction cannot express, the Bryntum Grid redraws all rows for these too
    private get mustReset(): boolean {
        const { store } = this;
        return !!(store.isGrouped || store.isTree);
    }

    private get isSuspended(): boolean {
        return this.suspendCount > 0 || this.api.isDestroyed();
    }

    private getRowNode(record: IBryntumRecord): IRowNode | undefined {
        const { api } = this;
        return api.getRowNode(this.getRowId({ data: record, level: 0, api, context: api.getGridOption('context') }));
    }

    private reset(): void {
        const { api } = this;
        if (this.isSuspended) {
            return;
        }
        api.setGridOption('rowData', BryntumStoreSync.getInitialRowData(this.store));
        // Rows are the same record objects, so the row diff misses field values changed without update events
        this.redrawCells();
    }

    // Changed values refresh normally, so only they flash. The forced pass redraws cells styled from record state
    // (such as modified fields) without flashing every cell
    private redrawCells(rowNodes?: IRowNode[]): void {
        this.api.refreshCells({ rowNodes });
        this.api.refreshCells({ rowNodes, force: true, suppressFlash: true });
    }

    private suspend(): void {
        this.suspendCount++;
    }

    private resume(): void {
        if (this.suspendCount > 0 && --this.suspendCount === 0) {
            this.reset();
        }
    }

    private onAdd({ records, oldIndex }: AddEvent): void {
        const { store, api } = this;
        if (this.isSuspended) {
            return;
        }

        const added = records.filter((record) => isDataRecord(record) && store.includes(record));
        const indices = added.map((record) => store.indexOf(record));

        // Inserting a record already in the store moves it, a transaction would add a duplicate row for it.
        // Records not landing in one contiguous block (a sorted store) cannot be added at a single index
        let mustReset = this.mustReset || oldIndex != null;
        for (let i = 0, len = added.length; !mustReset && i < len; ++i) {
            mustReset = !!this.getRowNode(added[i]) || indices[i] !== indices[0] + i;
        }

        if (mustReset) {
            this.reset();
        } else if (added.length) {
            api.applyTransaction({ add: added, addIndex: indices[0] });
        }
    }

    private onRemove({ records, isMove }: RemoveEvent): void {
        // A move is handled by the add which follows
        if (this.isSuspended || isMove) {
            return;
        }

        if (this.mustReset) {
            this.reset();
            return;
        }

        const remove = records.filter((record) => this.getRowNode(record));
        if (remove.length) {
            this.api.applyTransaction({ remove });
        }
    }

    private onRemoveAll(): void {
        if (!this.isSuspended) {
            this.api.setGridOption('rowData', []);
        }
    }

    private onReplace({ records, all }: ReplaceEvent): void {
        const { store, api } = this;
        if (this.isSuspended) {
            return;
        }

        if (all || this.mustReset) {
            this.reset();
            return;
        }

        for (let i = 0, len = records.length; i < len; ++i) {
            const [oldRecord, newRecord] = records[i];
            const oldNode = this.getRowNode(oldRecord);
            const visible = store.includes(newRecord);

            // Same row id, swap the data of the existing row
            if (oldNode && visible && oldNode.id === this.getRowNode(newRecord)?.id) {
                api.applyTransaction({ update: [newRecord] });
            } else {
                api.applyTransaction({
                    remove: oldNode ? [oldRecord] : [],
                    add: visible ? [newRecord] : [],
                    addIndex: store.indexOf(newRecord),
                });
            }
        }
    }

    private onUpdate({ record }: { record: IBryntumRecord }): void {
        const node = !this.isSuspended && this.getRowNode(record);

        // Not rendered, or its id changed which the idChange reset handles
        if (node) {
            this.api.applyTransaction({ update: [record] });
            // Cell renderers may read other fields than the one changed
            this.redrawCells([node]);
        }
    }

    private refreshRows(records: IBryntumRecord[]): void {
        const rowNodes: IRowNode[] = [];
        for (let i = 0, len = this.isSuspended ? 0 : records.length; i < len; ++i) {
            const node = this.getRowNode(records[i]);
            if (node) {
                rowNodes.push(node);
            }
        }

        if (rowNodes.length) {
            this.redrawCells(rowNodes);
        }
    }

    // The initial commit of a project writes calculated values silently, only announced by dataReady
    private onProjectDataReady({ records }: { records?: Iterable<IBryntumRecord> }): void {
        if (records) {
            this.refreshRows([...records]);
        } else if (!this.isSuspended) {
            this.redrawCells();
        }
    }

    // Modified state is cleared, cells styled from it must redraw
    private onCommit({ changes }: CommitEvent): void {
        this.refreshRows([...(changes?.modified ?? []), ...(changes?.added ?? [])]);
    }

    private onClearChanges({ record }: { record: IBryntumRecord }): void {
        this.refreshRows([record]);
    }

    private onBeforeRequest(): void {
        if (!this.api.isDestroyed()) {
            this.api.setGridOption('loading', true);
        }
    }

    private onAfterRequest(): void {
        if (!this.api.isDestroyed()) {
            this.api.setGridOption('loading', false);
        }
    }
}
