import { LocalEventService } from 'ag-stack';

import type {
    AgColumn,
    AgProvidedColumnGroup,
    BeanCollection,
    ColDef,
    IDeferredColumnStaging,
    IEventEmitter,
    IEventListener,
} from 'ag-grid-community';

import { getProvidedGroupDisplayName } from '../columns/providedColumnGroupUtils';

type ColumnModelItemEvent = 'expandedChanged';
export class ColumnModelItem implements IEventEmitter<ColumnModelItemEvent> {
    private readonly localEventService: LocalEventService<ColumnModelItemEvent> = new LocalEventService();

    public readonly columnGroup: AgProvidedColumnGroup;
    public readonly column: AgColumn;
    public readonly children: ColumnModelItem[];

    private _expanded: boolean | undefined;
    public passesFilter: boolean;
    public ariaPosInSet: number;
    public ariaSetSize: number;

    private cachedName: string | null = null;
    /** -1 never matches a real `colDefsVersion`, so the first read always resolves. */
    private cachedNameVersion: number = -1;
    private cachedNameOverride: string | null = null;
    private cachedNameStagedColDef: ColDef | undefined = undefined;

    constructor(
        private readonly beans: BeanCollection,
        columnOrGroup: AgColumn | AgProvidedColumnGroup,
        public readonly depth: number,
        public readonly group = false,
        expanded?: boolean,
        /** What a deferred panel stages, for the name the item shows until Apply. */
        private readonly staging?: IDeferredColumnStaging
    ) {
        if (group) {
            this.columnGroup = columnOrGroup as AgProvidedColumnGroup;
            this._expanded = expanded;
            this.children = [];
        } else {
            this.column = columnOrGroup as AgColumn;
        }
    }

    // OPTIMIZATION: resolved on read so a name change is picked up without rebuilding the tree, but
    // memoised against its only two inputs so a user `headerValueGetter` runs once per change rather
    // than once per read - search filtering and row recycling both read this for every item.
    // The aggregation decoration (e.g. `sum(Gold)`) is applied per read: the memo key does not track its inputs.
    public get displayName(): string | null {
        const name = this.nameWithoutAggFunc;
        const aggColNameSvc = this.beans.aggColNameSvc;
        return aggColNameSvc && !this.group ? aggColNameSvc.getHeaderName(this.column, name) : name;
    }

    public get nameWithoutAggFunc(): string | null {
        const { beans, group, columnGroup, column, staging } = this;
        const colModel = beans.colModel;
        const version = colModel.colDefsVersion;
        // the memo key holds the name service's inputs: the colDefs, the override and the staged colDef
        const colNames = beans.colNames;
        const override = group
            ? colNames.getGroupHeaderNameOverride(columnGroup, staging)
            : colNames.getColumnHeaderNameOverride(column, staging);
        const stagedColDef = group ? undefined : staging?.getStagedColDef(column);

        if (
            version !== this.cachedNameVersion ||
            override !== this.cachedNameOverride ||
            stagedColDef !== this.cachedNameStagedColDef
        ) {
            this.cachedNameVersion = version;
            this.cachedNameOverride = override;
            this.cachedNameStagedColDef = stagedColDef;
            this.cachedName = group
                ? getProvidedGroupDisplayName(beans, columnGroup, 'columnToolPanel', staging)
                : beans.colNames.getDisplayNameForColumn(column, 'columnToolPanel', false, staging);
        }

        return this.cachedName;
    }

    public get expanded(): boolean {
        return !!this._expanded;
    }

    public set expanded(expanded: boolean) {
        if (expanded === this._expanded) {
            return;
        }
        this._expanded = expanded;
        this.localEventService.dispatchEvent({ type: 'expandedChanged' });
    }

    public addEventListener<T extends ColumnModelItemEvent>(
        eventType: T,
        listener: IEventListener<ColumnModelItemEvent>
    ): void {
        this.localEventService.addEventListener(eventType, listener);
    }

    public removeEventListener<T extends ColumnModelItemEvent>(
        eventType: T,
        listener: IEventListener<ColumnModelItemEvent>
    ): void {
        this.localEventService.removeEventListener(eventType, listener);
    }
}
