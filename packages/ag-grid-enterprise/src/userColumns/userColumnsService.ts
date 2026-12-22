import { _jsonEquals } from 'ag-stack';

import type {
    AgColumn,
    AgProvidedColumnGroup,
    CalculatedExpressionError,
    ColDef,
    ColGroupDef,
    ColumnEventType,
    ColumnIdAllocator,
    ColumnPinnedType,
    ColumnState,
    ColumnTreeBuild,
    ColumnTreePadder,
    IColumnStateUpdateStrategy,
    IUserColumnsService,
    NamedBean,
    UserColumnState,
} from 'ag-grid-community';
import { BeanStub, _createUserColumn, _toColumnId, _warnOnce, forEachColDef } from 'ag-grid-community';

import {
    appendColumnToEmptyGroup,
    appendColumnToTree,
    findLastColumnInGroup,
    getBuildColumn,
} from '../columns/columnTreeEdit';

/** One column a user created at runtime, owned across rebuilds: its `userColumns` entry and its column. */
export interface UserColumnRecord {
    readonly kind: UserColumnKind;
    readonly declared: false;
    colDef: ColDef;
    /** Authored definition merged with defaults and types, excluding a kind's per-build processing. */
    resolvedAuthoredColDef?: ColDef;
    /** Source col, or `null`: its tree slot when a leaf, its display seat when shown (the auto-group col too). */
    anchorColId: string | null;
    /** The aggregation and Show Values As a copy's column starts with, in its definition at each of its builds. */
    initialState?: ColDef;
    /** The visibility, pin, width and flex a copy's column is made with, over its definition's. */
    initialColumnState?: ColDef;
    /** The pin of the column it was added beside, applied as its first column is made unless its definition pins it. */
    initialPinned?: ColumnPinnedType;
    /** Owned AgColumn for stable identity across refreshes; `null` until built. The rebuild sweep destroys it. */
    instance: AgColumn | null;
    /** The group the column goes into when it is not beside its source. */
    parentGroupId: string | null;
    /** The validation rejection a calculated column is saved with. */
    expressionError?: CalculatedExpressionError;
    /** A move of it, or the last ordered column state, left it away from its source: order-keeping rebuilds keep it. */
    placedByUser?: boolean;
    /** The column a duplicate copies. */
    sourceColId?: string;
}

/** What a kind saves in `userColumns` about a column `columnDefs` declares: the properties the user changed, or its
 *  removal. */
export interface DeclaredColumnEntry {
    readonly kind: UserColumnKind;
    readonly declared: true;
    readonly removed?: boolean;
    readonly properties?: ColDef;
    readonly expressionError?: CalculatedExpressionError;
}

/** A `userColumns` entry describing no column, saved back as read: one no registered kind owns, as given. */
interface UnownedEntry {
    readonly kind: null;
    readonly state: UserColumnState;
}

export type UserColumnEntry = UserColumnRecord | DeclaredColumnEntry | UnownedEntry;

/** This build's definition of a record whose definition, as the build resolved it, is `colDef`. */
export type UserColDefProcessor = (record: UserColumnRecord, colId: string, colDef: ColDef) => ColDef;

/** A record's writes at its build's commit: its column, and what {@link UserColumnKind.resolveRecord} gave. */
interface RecordCommit {
    readonly record: UserColumnRecord;
    readonly colDef: ColDef | null | undefined;
    readonly instance: AgColumn;
}

/** A feature whose users create columns: calculated columns, duplicates. */
export interface UserColumnKind {
    /** Prefix of the colIds {@link UserColumnsService.createUniqueColId} hands out for this kind. */
    readonly idPrefix: string;
    isEnabled(): boolean;
    /** Whether the kind's columns outlive a `columnDefs` update, keeping the definitions they were built with. */
    readonly survivesColumnDefs: boolean;
    /** Whether a column whose source is in the build goes right after it, whatever group its entry names. */
    readonly staysBySource: boolean;
    /** Whether the kind's columns are copies made with Duplicate Column. */
    readonly makesCopies: boolean;
    /** The definition of `record`'s column once defaults and column types are merged in, at every merge. */
    resolveColDef(colDef: ColDef, record: UserColumnRecord): ColDef;
    /** Whether `state`, a `userColumns` entry, is one of this kind's. */
    ownsState(state: UserColumnState): boolean;
    /** What `state` describes: a column, a declared column's change, an entry saved back as read; `null`, dropped. */
    readState(state: UserColumnState, colId: string): UserColumnEntry | null;
    /** The `userColumns` entry saving `entry`, of the kinds `readState` gives. */
    writeState(entry: UserColumnRecord | DeclaredColumnEntry, colId: string): UserColumnState;
    /** The definitions this build gives the kind's records; called per build and per staged column or update. */
    createColDefProcessor(build: ColumnTreeBuild): UserColDefProcessor;
    /** Reads only: the definition `record` takes from its source in the build; `null`: none, beside it all the same. */
    resolveRecord?(
        record: UserColumnRecord,
        colId: string,
        colsById: ReadonlyMap<string, AgColumn>
    ): ColDef | null | undefined;
    /** A column state op is changing the section or the records: it raises no event of the kind for their columns. */
    markStateOp?(): void;
}

/** A record of a `kind` column no build has made yet. */
export function createRecord(
    kind: UserColumnKind,
    colDef: ColDef,
    sourceColId: string | undefined,
    parentGroupId: string | null
): UserColumnRecord {
    return { kind, declared: false, colDef, anchorColId: null, instance: null, parentGroupId, sourceColId };
}

function getParentGroupId(column: AgColumn | null | undefined): string | null {
    return column?.getFirstRealParent()?.groupId ?? null;
}

export class UserColumnsService extends BeanStub implements NamedBean, IUserColumnsService {
    public readonly beanName = 'userColsSvc' as const;

    /** The `userColumns` section by colId, in its order: the created columns, built or not (their colId declared, or
     *  their kind off), what the kinds save about declared ones, and the entries no registered kind owns, as given. */
    public readonly entries = new Map<string, UserColumnEntry>();
    /** Live records by colId, in creation order (the seat order), which a setState reordering the section keeps. */
    public readonly records = new Map<string, UserColumnRecord>();
    /** Records `resetColumnState` parked for `applyColumnState`, in `records` order; in neither map above. */
    private readonly parked = new Map<string, UserColumnRecord>();
    /** Records of the copies a deferred Columns Tool Panel shows until Apply, by colId: no build holds them. */
    public readonly staged = new Map<string, UserColumnRecord>();
    /** Highest index handed out per colId prefix, so {@link createUniqueColId} reuses none while the grid lives. */
    private readonly lastIndexByPrefix = new Map<string, number>();
    private readonly kinds: UserColumnKind[] = [];
    /** `colModel.colDefs` the declared lookup was built from; a new array rebuilds it. */
    private declaredDefsSource: (ColDef | ColGroupDef)[] | null | undefined;
    private declaredDefs = new Map<string, ColDef>();
    /** The record writes of the build in progress, made by {@link commitBuild}. */
    private readonly commits: RecordCommit[] = [];

    public hasUserColumns(): boolean {
        return this.entries.size !== 0;
    }

    /** Saves `entry` for the declared column `colId`; `null` drops it, reverting the column to its declaration. */
    public setDeclaredEntry(colId: string, entry: DeclaredColumnEntry | null): void {
        if (entry === null) {
            this.entries.delete(colId);
        } else {
            this.entries.set(colId, entry);
        }
    }

    /** The definition the developer declared for `colId`, untouched by any entry. The built column cannot serve: its
     *  `userProvidedColDef` has the entry merged in, and a removed column is not built at all. */
    public getDeclaredDef(colId: string): ColDef | undefined {
        const colDefs = this.beans.colModel.colDefs ?? null;
        if (this.declaredDefsSource !== colDefs) {
            const declaredDefs = new Map<string, ColDef>();
            collectDeclaredDefs(colDefs, declaredDefs);
            this.declaredDefs = declaredDefs;
            this.declaredDefsSource = colDefs;
        }
        return this.declaredDefs.get(colId);
    }

    public resolveColDef(colDef: ColDef, colId: string): ColDef {
        const record = this.getRecord(colId);
        if (record === undefined) {
            return colDef;
        }
        return record.kind.resolveColDef(colDef, record);
    }

    public isDeclared(colId: string): boolean {
        return this.getDeclaredDef(colId) !== undefined;
    }

    /** Matching happens on the declared key, before the build allocates a suffixed id for duplicates, so entries for
     *  several definitions sharing a `field` follow declaration order rather than the ids they end up with. */
    public overrideFor(def: ColDef): ColDef | null | undefined {
        const colId = _toColumnId(def.colId ?? def.field);
        const entry = colId == null ? undefined : this.entries.get(colId);
        // a kind turned off keeps its entries saved, leaving the developer's columns alone
        if (entry === undefined || entry.kind === null || !entry.declared || !entry.kind.isEnabled()) {
            return undefined;
        }
        if (entry.removed) {
            return null;
        }
        const properties = entry.properties;
        return properties ? { ...def, ...properties } : undefined;
    }

    public isCreated(colId: string): boolean {
        return this.records.has(colId);
    }

    public getSourceColId(colId: string): string | null {
        return this.getRecord(colId)?.sourceColId ?? null;
    }

    /** The record of the created column `colId`, else of the copy a deferred Columns Tool Panel stages as `colId`. */
    public getRecord(colId: string): UserColumnRecord | undefined {
        return this.records.get(colId) ?? this.staged.get(colId);
    }

    public getUserColumnsState(): UserColumnState[] | undefined {
        const entries = this.entries;
        if (entries.size === 0) {
            return undefined;
        }
        const states: UserColumnState[] = [];
        entries.forEach((entry, colId) => {
            if (entry.kind === null) {
                states.push(entry.state);
            } else {
                states.push(entry.kind.writeState(entry, colId));
            }
        });
        return states;
    }

    /** Owns `colId`, a `kind` column added beside `anchorColumn` with its pin; a duplicate copies `sourceColId`. */
    public add(
        kind: UserColumnKind,
        colId: string,
        colDef: ColDef,
        anchorColumn: AgColumn | null | undefined,
        sourceColId: string | undefined
    ): UserColumnRecord {
        this.parked.delete(colId);
        const record = createRecord(kind, colDef, sourceColId, getParentGroupId(anchorColumn));
        record.anchorColId = anchorColumn?.colId ?? null;
        record.initialPinned = anchorColumn?.pinned;
        this.records.set(colId, record);
        this.entries.set(colId, record);
        return record;
    }

    /** A staged copy: the record {@link add} would own, held apart, and its column, made as a build makes it. */
    public stage(
        kind: UserColumnKind,
        colId: string,
        colDef: ColDef,
        anchorColumn: AgColumn,
        sourceColId: string | undefined,
        expressionError: CalculatedExpressionError | undefined
    ): AgColumn {
        const beans = this.beans;
        const record = createRecord(kind, colDef, sourceColId, getParentGroupId(anchorColumn));
        record.anchorColId = anchorColumn.colId;
        record.expressionError = expressionError;
        this.staged.set(colId, record);
        const processed = kind.createColDefProcessor(beans.colModel.colDefBuild!)(record, colId, colDef);
        const column = _createUserColumn(beans, processed, colId, true, 0, kind.makesCopies);
        column.originalParent = anchorColumn.originalParent;
        column.addDestroyFunc(() => this.staged.delete(colId));
        record.instance = column;
        return column;
    }

    /** Runs `change`, a user's change to the created columns, keeping what a deferred Columns Tool Panel staged. */
    public applyKeepingStagedChanges(change: () => void): void {
        // registered only with the modules whose panels stage changes
        const updateStrategy: IColumnStateUpdateStrategy | undefined = this.beans.columnStateUpdateStrategy;
        if (updateStrategy) {
            updateStrategy.applyKeepingPendingChanges(change);
        } else {
            change();
        }
    }

    /** Stops owning `colId` and re-seats the columns added from it; returns whether it was owned. */
    public remove(colId: string): boolean {
        const records = this.records;
        if (!records.delete(colId)) {
            return false;
        }
        this.entries.delete(colId);
        this.clearAnchorsOn(colId);
        return true;
    }

    /** Seats the columns added from the deleted `colId` beside the source their entry names, else nowhere. */
    private clearAnchorsOn(colId: string): void {
        const unanchor = (entry: UserColumnEntry): void => {
            if (entry.kind === null || entry.declared || entry.anchorColId !== colId) {
                return;
            }
            // a copy made from a copy goes back beside the source its entry names
            const sourceColId = entry.sourceColId;
            entry.anchorColId = sourceColId === undefined || sourceColId === colId ? null : sourceColId;
        };
        this.entries.forEach(unanchor); // every record, and the copies whose colId the definitions declare
        this.parked.forEach(unanchor);
        this.staged.forEach(unanchor);
    }

    public applyStagedAnchors(source: ColumnEventType): void {
        const records = this.records;
        let changed = false;
        for (const [colId, staged] of this.staged) {
            const record = records.get(colId);
            if (record === undefined || record.anchorColId === staged.anchorColId) {
                continue;
            }
            record.anchorColId = staged.anchorColId;
            changed = true;
        }
        if (changed) {
            this.beans.colModel.rebuildCols(source);
        }
    }

    public dropStaged(colId: string): void {
        this.beans.context.destroyBean(this.staged.get(colId)?.instance ?? undefined);
        this.clearAnchorsOn(colId);
    }

    /** The records' previous instances, standing in for them in a build that has not made them yet. */
    public getInstances(): readonly AgColumn[] | null {
        if (this.records.size === 0) {
            return null; // asked on every rebuild
        }
        const instances: AgColumn[] = [];
        for (const record of this.records.values()) {
            const col = record.instance;
            if (col) {
                instances.push(col);
            }
        }
        return instances;
    }

    public beginBuild(ids: ColumnIdAllocator): void {
        for (const [colId, record] of this.records) {
            if (record.kind.isEnabled()) {
                ids.claim(colId);
            } else {
                record.instance = null; // a kind turned back on makes new columns
            }
        }
    }

    public contributeTo(build: ColumnTreeBuild, padder: ColumnTreePadder): readonly AgColumn[] | null {
        const records = this.records;
        this.commits.length = 0; // an interrupted build's
        // Changes to `columnDefs`-declared cols are applied through `overrideFor`; here we only splice in created cols.
        if (records.size === 0) {
            return null;
        }
        let processors: Map<UserColumnKind, UserColDefProcessor> | null = null;
        for (const record of records.values()) {
            const kind = record.kind;
            if (processors?.has(kind) || !kind.isEnabled()) {
                continue;
            }
            processors ??= new Map();
            processors.set(kind, kind.createColDefProcessor(build));
        }
        if (processors === null) {
            return null;
        }
        const built = processors;
        let copies: AgColumn[] | null = null;

        // Each col goes after its anchor when that is a leaf of its entry's group (a copy: of any group), else after
        // that group's last col; `seatUserCols` seats it after its anchor in display order, as a non-leaf anchor needs.
        const placed = new Set<string>();
        // per group, the last column placed in it by group: one placed there next follows it
        const lastPlacedInGroup = new Map<AgProvidedColumnGroup, AgColumn>();
        const place = (record: UserColumnRecord, colId: string): void => {
            const processor = built.get(record.kind);
            if (processor === undefined || placed.has(colId)) {
                return;
            }
            placed.add(colId); // before its source, so a source cycle ends
            const sourceId = record.anchorColId;
            const sourceRecord = sourceId == null ? undefined : records.get(sourceId);
            if (sourceRecord !== undefined) {
                place(sourceRecord, sourceId!); // a source later in the map first, so it is built to follow
            }
            const resolved = record.kind.resolveRecord?.(record, colId, build.colsById);
            const agCol = this.getOrCreateColumn(record, colId, build, processor, resolved);
            if (resolved !== undefined || agCol !== record.instance) {
                this.commits.push({ record, colDef: resolved, instance: agCol });
            }
            if (record.kind.makesCopies) {
                copies ??= [];
                copies.push(agCol);
            }
            // a record its source resolves goes beside it, copied or not
            const anchorId = resolved === undefined ? record.anchorColId : record.sourceColId!;
            const groupId = build.treeDepth === 0 ? null : record.parentGroupId;
            const anchor = anchorId == null || anchorId === colId ? undefined : getBuildColumn(build, anchorId);
            if (anchor !== undefined && (record.kind.staysBySource || getParentGroupId(anchor) === groupId)) {
                appendColumnToTree(build, agCol, anchorId!);
                return;
            }
            const group = groupId === null ? undefined : build.groupsById.get(groupId);
            if (group === undefined) {
                appendColumnToTree(build, agCol);
                return;
            }
            const afterColId = findLastColumnInGroup(build, group, lastPlacedInGroup.get(group));
            if (afterColId === undefined) {
                appendColumnToEmptyGroup(build, padder, agCol, group);
            } else {
                appendColumnToTree(build, agCol, afterColId);
            }
            lastPlacedInGroup.set(group, agCol);
        };
        records.forEach(place);
        return copies;
    }

    public commitBuild(): void {
        const commits = this.commits;
        for (let i = 0, len = commits.length; i < len; ++i) {
            const { record, colDef, instance } = commits[i];
            if (colDef !== undefined) {
                record.anchorColId = record.sourceColId!;
                if (colDef !== null) {
                    record.colDef = colDef;
                }
            }
            if (record.instance !== instance) {
                if (getInitialAggregation(record) === undefined) {
                    record.initialState = undefined; // its first column is gone: the next ones start without it
                }
                record.instance = instance; // a new column, made with the record's start state
                record.initialColumnState = undefined;
                record.initialPinned = undefined;
            }
        }
    }

    public seatUserCols(
        colsList: AgColumn[],
        colsById: Record<string, AgColumn>,
        keptCols: ReadonlyMap<AgColumn, number> | null
    ): AgColumn[] {
        if (this.records.size === 0) {
            return colsList;
        }
        let followers: Map<AgColumn, AgColumn[]> | null = null;
        let seated: Set<AgColumn> | null = null;
        // Map order is add order, so each source's list ends with its newest follower.
        for (const record of this.records.values()) {
            const col = record.instance;
            if (col?.inColsList) {
                if (keptCols === null) {
                    record.placedByUser = false; // an order from the definitions the column is in resets its move
                }
                if (this.isSeatedBySource(record, colsById, keptCols)) {
                    followers ??= new Map();
                    seated ??= new Set();
                    const rootId = keptCols?.has(col) ? this.rootSourceId(record) : null;
                    const source = (rootId === null ? undefined : colsById[rootId]) ?? colsById[record.anchorColId!];
                    addFollower(followers, source, col, keptCols);
                    seated.add(col);
                }
            }
        }
        if (followers === null || seated === null) {
            return colsList;
        }
        const result: AgColumn[] = [];
        for (let i = 0, len = colsList.length; i < len; ++i) {
            const col = colsList[i];
            if (!seated.has(col)) {
                pushWithFollowers(result, col, followers);
            }
        }
        if (result.length < colsList.length) {
            const pushed = new Set(result);
            for (const col of seated) {
                if (pushed.has(col)) {
                    continue;
                }
                result.push(col); // a source cycle no shown column reaches
            }
        }
        return result;
    }

    /** The source a created col's chain of created sources starts from. */
    private rootSourceId(record: UserColumnRecord | undefined): string | null {
        const records = this.records;
        let anchorId = record?.anchorColId ?? null;
        for (let steps = records.size; anchorId != null && steps > 0; --steps) {
            const next = records.get(anchorId);
            if (next === undefined) {
                return anchorId;
            }
            anchorId = next.anchorColId ?? null;
        }
        return null; // no source, or a source cycle
    }

    /** Whether only cols sharing its chain's root stand between `cols[index]` and its source or that root. */
    private isAtSeat(cols: readonly AgColumn[], index: number, sourceId: string, rootId: string): boolean {
        const records = this.records;
        for (let i = index - 1; i >= 0; --i) {
            const colId = cols[i].colId;
            if (colId === sourceId || colId === rootId) {
                return true;
            }
            if (this.rootSourceId(records.get(colId)) !== rootId) {
                return false;
            }
        }
        return false;
    }

    public markPlacedByOrder(order: readonly AgColumn[], start: number, end: number): void {
        const records = this.records;
        for (let i = records.size === 0 ? end : start; i < end; ++i) {
            const col = order[i];
            const record = records.get(col.colId);
            const rootId = record?.instance === col ? this.rootSourceId(record) : null;
            if (rootId != null) {
                record!.placedByUser = !this.isAtSeat(order, i, record!.anchorColId!, rootId);
            }
        }
    }

    /** A col with a shown source moves; with `keptCols`, one not user-placed if it or a chain source lost its place. */
    private isSeatedBySource(
        record: UserColumnRecord,
        colsById: Record<string, AgColumn>,
        keptCols: ReadonlyMap<AgColumn, number> | null
    ): boolean {
        const records = this.records;
        const col = record.instance!;
        let current = col;
        let currentRecord: UserColumnRecord | undefined = record;
        for (let steps = records.size; steps > 0; --steps) {
            // a col kept ahead of a placed source of its chain still follows the chain's root
            if (
                keptCols !== null &&
                currentRecord?.placedByUser &&
                (current === col || keptCols.get(col)! > keptCols.get(current)!)
            ) {
                return false;
            }
            const anchorId = currentRecord?.anchorColId;
            const anchor = anchorId == null ? undefined : colsById[anchorId];
            if (anchor === undefined || anchor === current || !anchor.inColsList) {
                return false;
            }
            if (keptCols === null || !keptCols.has(current) || !keptCols.has(anchor)) {
                return true;
            }
            currentRecord = records.get(anchor.colId);
            if (currentRecord === undefined) {
                return false;
            }
            current = anchor;
        }
        return false;
    }

    public parkUserColumns(source: ColumnEventType): void {
        const { records, entries } = this;
        if (entries.size === 0) {
            return; // `records` holds only colIds `entries` has
        }
        this.markStateOp(); // before the section is cleared, so the columns it reverts are named
        // Parked for a later `applyColumnState`; the rebuild below destroys the instances.
        records.forEach((record, colId) => {
            if (!record.kind.staysBySource) {
                record.parentGroupId = getParentGroupId(record.instance); // where a restore puts it back
            }
            record.placedByUser = false;
            record.instance = null;
            this.parked.set(colId, record);
        });
        records.clear();
        entries.clear();
        this.beans.colModel.rebuildCols(source);
    }

    public resetUserColumnDefs(): void {
        this.declaredDefsSource = undefined; // an api update forces the same array through, changed in place
        const { records, entries, parked } = this;
        if (entries.size === 0 && parked.size === 0) {
            return; // `records` holds only colIds `entries` has
        }
        // A `columnDefs` update keeps the entries of kinds outliving it; one whose colId it declares has no column.
        parked.clear();
        entries.forEach((entry, colId) => {
            if (entry.kind === null || entry.declared || !entry.kind.survivesColumnDefs) {
                entries.delete(colId); // safe: Map iteration tolerates deleting the current key
            }
        });
        records.forEach((record, colId) => {
            const kept = entries.has(colId);
            if (kept && !this.isDeclared(colId)) {
                return;
            }
            if (kept) {
                _warnOnce(`userColumns: colId '${colId}' is declared in columnDefs; skipping.`);
                record.instance = null; // the rebuild destroys it; an update undeclaring the colId builds a new one
            }
            records.delete(colId); // safe: Map iteration tolerates deleting the current key
            this.clearAnchorsOn(colId);
        });
        // A copy kept with no column (its colId was declared before) is one the new definitions now allow.
        this.adoptUserColumns();
    }

    /** Builds the section's created columns no build has: restored, of a kind turned on, or no longer declared. */
    public adoptUserColumns(): boolean {
        const records = this.records;
        let adopted = false;
        this.entries.forEach((entry, colId) => {
            if (entry.kind === null || entry.declared || records.has(colId) || !entry.kind.isEnabled()) {
                return;
            }
            // `columnDefs` owns the colId, so the user column cannot take it without clobbering a real
            // column — including one currently hidden by a removal, which is not in the built columns.
            if (this.isDeclared(colId)) {
                _warnOnce(`userColumns: colId '${colId}' is declared in columnDefs; skipping.`);
                return;
            }
            this.parked.delete(colId);
            // A copy keeps its anchor: its source once a build copied it, else none until one does.
            if (!entry.kind.staysBySource) {
                entry.anchorColId = this.findAnchorInGroup(entry.parentGroupId);
            }
            records.set(colId, entry);
            adopted = true;
        });
        return adopted;
    }

    /** The last leaf of `groupId` surviving the coming rebuild, to build a restored column into that group:
     *  `colDefList` still holds the leaves this restore drops. */
    private findAnchorInGroup(groupId: string | null): string | null {
        if (groupId === null) {
            return null;
        }
        const cols = this.beans.colModel.colDefList;
        for (let i = cols.length - 1; i >= 0; --i) {
            const col = cols[i];
            if (getParentGroupId(col) !== groupId) {
                continue;
            }
            const colId = col.colId;
            const entry = this.entries.get(colId);
            if (entry !== undefined && entry.kind !== null && entry.declared && entry.removed) {
                continue;
            }
            if (this.isDeclared(colId) || this.records.has(colId)) {
                return colId;
            }
        }
        return null;
    }

    public restoreUserColumnDefs(state: ColumnState[], source: ColumnEventType): void {
        const parked = this.parked;
        if (!parked.size) {
            return;
        }
        const stateColIds = new Set<string | null>();
        for (let i = 0, len = state.length; i < len; ++i) {
            stateColIds.add(_toColumnId(state[i].colId));
        }
        let restored = false;
        // In parked order, not the state's: the map's order is the add order the placement reads.
        for (const [colId, record] of parked) {
            if (!stateColIds.has(colId) || !record.kind.isEnabled()) {
                continue;
            }
            // parked and live records are disjoint: each path making a colId live removes it from `parked`
            parked.delete(colId);
            this.records.set(colId, record);
            this.entries.set(colId, record);
            restored = true;
        }
        if (restored) {
            this.refreshUserColumns(source);
        }
    }

    private refreshUserColumns(source: ColumnEventType): void {
        this.markStateOp();
        this.beans.colModel.rebuildCols(source);
    }

    /** In the caller's column update, whose end clears the marks also when nothing changed and no rebuild follows. */
    public setUserColumnsState(states: UserColumnState[] | undefined, source: ColumnEventType): void {
        this.markStateOp(); // the columns the state drops
        const previousStates = this.getUserColumnsState();
        const { entries, records, lastIndexByPrefix } = this;
        entries.clear();
        for (let i = 0, len = states?.length ?? 0; i < len; ++i) {
            const state = states![i];
            const colId = _toColumnId(state.colId);
            if (colId == null) {
                continue;
            }
            const kind = this.findKind(state);
            if (kind === undefined) {
                entries.set(colId, { kind: null, state });
                continue;
            }
            const entry = kind.readState(state, colId);
            if (entry === null) {
                continue;
            }
            if (entry.kind === null || entry.declared) {
                entries.set(colId, entry);
                continue;
            }
            const prefix = kind.idPrefix;
            const index = colId.startsWith(prefix) ? Number(colId.slice(prefix.length)) : 0;
            // below 2 ** 52, leaving createUniqueColId room to count up: from 2 ** 53 `++` stops changing an index
            if (Number.isInteger(index) && index < 2 ** 52 && index > (lastIndexByPrefix.get(prefix) ?? 0)) {
                lastIndexByPrefix.set(prefix, index); // a restored id is one handed out, never to reuse
            }
            const existing = records.get(colId);
            if (existing?.kind !== kind || existing.sourceColId !== entry.sourceColId) {
                entries.set(colId, entry); // a new column: the previous one, if any, goes below
                continue;
            }
            // the column is kept; one outliving `columnDefs` updates keeps the definition it was made with
            if (!kind.survivesColumnDefs) {
                existing.colDef = entry.colDef;
                // An entry naming another group re-seats a built column, whose group a null instance would misread.
                const instance = existing.instance;
                if (instance !== null && entry.parentGroupId !== getParentGroupId(instance)) {
                    existing.anchorColId = this.findAnchorInGroup(entry.parentGroupId);
                }
            }
            existing.parentGroupId = entry.parentGroupId;
            existing.expressionError = entry.expressionError;
            entries.set(colId, existing);
        }
        let changed = false;
        records.forEach((record, colId) => {
            if (entries.get(colId) === record) {
                return;
            }
            records.delete(colId); // safe: Map iteration tolerates deleting the current key
            this.clearAnchorsOn(colId);
            changed = true;
        });
        // A column parked by `resetColumnState` is gone for good once a state replaces the section.
        this.parked.clear();
        // adopted so their edit/remove paths keep working
        changed = this.adoptUserColumns() || changed;
        if (changed || !_jsonEquals(previousStates, this.getUserColumnsState())) {
            this.refreshUserColumns(source);
        }
    }

    private findKind(state: UserColumnState): UserColumnKind | undefined {
        const kinds = this.kinds;
        for (let i = 0, len = kinds.length; i < len; ++i) {
            const kind = kinds[i];
            if (kind.ownsState(state)) {
                return kind;
            }
        }
        return undefined;
    }

    private markStateOp(): void {
        const kinds = this.kinds;
        for (let i = 0, len = kinds.length; i < len; ++i) {
            kinds[i].markStateOp?.();
        }
    }

    /** A colId with `kind`'s prefix that nothing holds and this grid never handed out. */
    public createUniqueColId(kind: UserColumnKind): string {
        const prefix = kind.idPrefix;
        const colModel = this.beans.colModel;
        const entries = this.entries;
        // Resume above the highest index handed out: a freed colId is silently satisfied by whatever outlives
        // the column and names it by id — a saved sort, or another expression (they store colIds, not headers).
        let index = this.lastIndexByPrefix.get(prefix) ?? 0;
        let colId: string;
        do {
            colId = `${prefix}${++index}`;
            // The entry check covers removed declared columns, which are absent from the built columns
            // but whose entry a new column with the same colId would overwrite.
        } while (
            colModel.getCol(colId) !== undefined ||
            colModel.getColGroup(colId) !== undefined || // column and group ids are one namespace
            entries.has(colId)
        );
        this.lastIndexByPrefix.set(prefix, index);
        return colId;
    }

    /** Registers a feature whose users create columns, in its `postConstruct`. */
    public registerKind(kind: UserColumnKind): void {
        this.kinds.push(kind);
    }

    private getOrCreateColumn(
        record: UserColumnRecord,
        colId: string,
        build: ColumnTreeBuild,
        processor: UserColDefProcessor,
        resolved: ColDef | null | undefined
    ): AgColumn {
        const colDef = processor(record, colId, resolved ?? record.colDef);
        // a resolved definition is a new column, which starts with the state it gives
        const existing = resolved ? null : record.instance;
        if (existing !== null) {
            // Reuse the owned instance (always alive: contributed/stamped every refresh, nulled when
            // parked/removed). Restamp + refresh colDef in case its definition changed.
            existing.buildToken = build.buildToken;
            // a column outliving `columnDefs` updates is not redefined by them
            existing.reapplyColDef(colDef, build.source);
            if (build.newColDefs && !record.kind.survivesColumnDefs) {
                build.stateAtCommit.push(existing);
            }
            return existing;
        }
        const { initialColumnState, initialPinned } = record;
        const startState =
            initialPinned === undefined || colDef.pinned !== undefined || colDef.initialPinned !== undefined
                ? initialColumnState
                : { ...initialColumnState, pinned: initialPinned };
        return _createUserColumn(
            this.beans,
            colDef,
            colId,
            true,
            build.buildToken,
            record.kind.makesCopies,
            startState
        );
    }
}

/** Sets `aggFunc` and `showValuesAs`, where given, in the create-only forms only a new column reads. */
export function setCreateOnlyAggregation(
    colDef: ColDef,
    aggFunc: ColDef['aggFunc'],
    showValuesAs: ColDef['showValuesAs']
): void {
    if (aggFunc !== undefined) {
        colDef.initialAggFunc = aggFunc ?? undefined;
    }
    if (showValuesAs !== undefined) {
        colDef.initialShowValuesAs = showValuesAs ?? undefined;
    }
}

/** The aggregation and Show Values As `record`'s column starts with: none once its first column is gone. */
export function getInitialAggregation(record: UserColumnRecord): ColDef | undefined {
    return record.instance === null && record.initialColumnState === undefined ? undefined : record.initialState;
}

/** `colDef` without `dropped`, copied when it holds one: a deleted key makes the definition a slow dictionary. */
export function withoutProperties(colDef: ColDef, dropped: readonly (keyof ColDef)[]): ColDef {
    const droppedLen = dropped.length;
    let i = 0;
    while (i < droppedLen && !(dropped[i] in colDef)) {
        ++i;
    }
    if (i === droppedLen) {
        return colDef;
    }
    const result: Record<string, unknown> = {}; // a plain object as every merged definition; its keys are the merge's
    const keys = Object.keys(colDef) as (keyof ColDef)[];
    for (let j = 0, len = keys.length; j < len; ++j) {
        const key = keys[j];
        if (!dropped.includes(key)) {
            result[key] = colDef[key];
        }
    }
    return result as ColDef;
}

const collectDeclaredDefs = (defs: (ColDef | ColGroupDef)[] | null | undefined, result: Map<string, ColDef>): void => {
    if (!defs) {
        return;
    }
    forEachColDef(defs, (colDef) => {
        // Same key the build matches on, before it allocates suffixed ids for duplicates.
        const colId = _toColumnId(colDef.colId ?? colDef.field);
        if (colId != null && !result.has(colId)) {
            result.set(colId, colDef);
        }
    });
};

/** Lists `col` after `source`; kept cols in their kept order, before the new ones, as the list is pushed in reverse. */
const addFollower = (
    followers: Map<AgColumn, AgColumn[]>,
    source: AgColumn,
    col: AgColumn,
    keptCols: ReadonlyMap<AgColumn, number> | null
): void => {
    let cols = followers.get(source);
    if (cols === undefined) {
        cols = [];
        followers.set(source, cols);
    }
    const keptAt = keptCols?.get(col);
    if (keptCols === null || keptAt === undefined) {
        cols.push(col);
        return;
    }
    let at = cols.length;
    while (at > 0 && (keptCols.get(cols[at - 1]) ?? -1) < keptAt) {
        --at;
    }
    cols.splice(at, 0, col);
};

/** Pushes `col`, then each col seated after it, newest first, each followed by its own. */
const pushWithFollowers = (result: AgColumn[], col: AgColumn, followers: Map<AgColumn, AgColumn[]>): void => {
    result.push(col);
    const cols = followers.get(col);
    if (cols === undefined) {
        return;
    }
    for (let i = cols.length - 1; i >= 0; --i) {
        pushWithFollowers(result, cols[i], followers);
    }
};
