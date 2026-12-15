import { _pushToMapArray } from 'ag-stack';

import type { BeanCollection } from '../../context/context';
import type { AgColumn } from '../../entities/agColumn';
import { AgProvidedColumnGroup } from '../../entities/agProvidedColumnGroup';
import type { ColDef, ColGroupDef } from '../../entities/colDef';
import type { ColumnEventType } from '../../events';
import type { KeptHierarchyLevels } from '../../interfaces/iGroupHierarchyColService';
import { _createUserColumn } from '../colDefUtils';
import type { ColWrapperCache } from '../columnGroups/colWrapperCache';
import { _toColumnId } from '../columnUtils';
import { ColumnIdAllocator } from './matching/columnIdAllocator';
import type { ColumnMatch } from './matching/columnMatcher';
import { _builtKeyOf, _isKeptGroupDef, _mergeGroupDef, matchColumns } from './matching/columnMatcher';

/** Opaque edit session over a build's leaves; enterprise splices (hierarchy, calc cols). @internal AG_GRID_INTERNAL */
export interface ColumnTreeEdit {
    commit(build: ColumnTreeBuild): void;
}

/** Pads a leaf spliced into the build as the walk pads a declared one; valid until the build commits.
 *  @internal AG_GRID_INTERNAL */
export interface ColumnTreePadder {
    /** Puts `col` under `parent` at `level`, in its kept padding chain or a new one down to leaf level. */
    padColumn(col: AgColumn, level: number, parent: AgProvidedColumnGroup | null): void;
}

/** {@link _buildColumnTree}'s tree, spliced across one rebuild; at depth 0 `columnTree` === `columns`.
 *  @internal AG_GRID_INTERNAL */
export interface ColumnTreeBuild {
    /** The definitions it was built from. */
    defs: (ColDef | ColGroupDef)[];
    /** Set on the last build rebuilt after a callback threw in the next: the error, for the caller to rethrow. */
    failure: { error: unknown } | null;
    columnTree: (AgColumn | AgProvidedColumnGroup)[];
    treeDepth: number;
    columns: AgColumn[];
    /** Every group built/reused (padding + non-padding); fed back as the next build's sweep input. */
    allGroups: AgProvidedColumnGroup[];
    marryChildren: boolean;
    /** Non-padding groups by `groupId`; the next build reuses them by id, those without one by `matchColumns`. */
    groupsById: Map<string, AgProvidedColumnGroup>;
    /** User cols by the string form of `colId`, in build order; for O(1) reuse. */
    colsById: Map<string, AgColumn>;
    /** Each `userProvidedColDef` object's first col. */
    colsByDef: Map<ColDef, AgColumn>;
    /** User cols by the key their id was made from (none: left out), in build order; several of a key: an array. */
    colsByKey: Map<string | null, AgColumn | AgColumn[]>;
    source: ColumnEventType;
    /** The user (re)set the definitions: reused cols take their stateful attrs at the commit. */
    newColDefs: boolean;
    /** The reused cols `newColDefs` redefined, in order: {@link AgColumn.applyRedefinedState} at the commit. */
    stateAtCommit: AgColumn[];
    buildToken: number;
    /** Padding-wrapper cache of the hierarchy and calc cols path; `null` for pivot result trees, which never splice. */
    wrapperCache: ColWrapperCache | null;
    /** Open edit session; null until the first splice and once the build commits it. */
    edit: ColumnTreeEdit | null;
    /** Every `columns` colId once a splice added some (the edit's index, left by its commit): else in `colsById`. */
    colIds: ReadonlyMap<string, unknown> | null;
}

/** Build a balanced column tree from `defs` (columns matched as Matching Columns documents), with a primary build's
 *  hierarchy and created columns, destroying the nodes of `previous` it did not keep (rebuilt as a callback throws).
 *  @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export function _buildColumnTree(
    beans: BeanCollection,
    defs: (ColDef | ColGroupDef)[],
    primaryColumns: boolean,
    previous: ColumnTreeBuild | null,
    source: ColumnEventType,
    newColDefs: boolean,
    failure: { error: unknown } | null = null
): ColumnTreeBuild {
    let builder: ColumnTreeBuilder | undefined;
    try {
        builder = new ColumnTreeBuilder(beans, defs, primaryColumns, previous, source, newColDefs, failure);
        const build = builder.build();
        if (primaryColumns) {
            const { groupHierarchyColSvc, userColsSvc } = beans;
            const ids = builder.ids;
            groupHierarchyColSvc?.contributeTo(build, ids, builder.keptHierarchyLevels);
            const copies = userColsSvc?.contributeTo(build, builder);
            groupHierarchyColSvc?.contributeCreated(build, ids, copies);
            userColsSvc?.commitBuild(); // after the build's last callback
        }
        finalizeColumnTree(build, previous);
        return build;
    } catch (error) {
        if (previous === null) {
            throw error;
        }
        // a callback threw (a `dataTypeMatcher`): `previous` stays the live build, so its nodes get its token back
        restampBuild(previous);
        if (failure !== null) {
            throw failure.error; // rebuilding `previous` threw too
        }
        // the walk wrote into `previous`'s nodes: its definitions, rebuilt over them, give them back its tree
        const restored = _buildColumnTree(beans, previous.defs, primaryColumns, previous, source, false, { error });
        if (builder !== undefined) {
            const aborted = builder.result;
            finalizeColumnTree(restored, aborted);
            for (const group of aborted.groupsById.values()) {
                if (!group.isAlive() || group.buildToken === restored.buildToken) {
                    continue;
                }
                group.destroy(); // its children threw: in no list `finalizeColumnTree` reads
            }
        }
        return restored;
    }
}

const restampBuild = (build: ColumnTreeBuild): void => {
    const buildToken = build.buildToken;
    const cols = build.columns;
    for (let i = 0, len = cols.length; i < len; ++i) {
        cols[i].buildToken = buildToken;
    }
    const groups = build.allGroups;
    for (let i = 0, len = groups.length; i < len; ++i) {
        groups[i].buildToken = buildToken;
    }
};

/** Applies the queued state, commits the build's splices and destroys the nodes of `previous` it did not keep. */
const finalizeColumnTree = (build: ColumnTreeBuild, previous: ColumnTreeBuild | null): void => {
    const redefined = build.stateAtCommit;
    for (let i = 0, len = redefined.length; i < len; ++i) {
        redefined[i].applyRedefinedState(build.source);
    }
    build.edit?.commit(build);
    build.edit = null; // the build outlives this rebuild as the next one's input: its splices are over
    const buildToken = build.buildToken;
    build.wrapperCache?.evict(buildToken);
    if (previous === null) {
        return;
    }
    // By the flat lists: they reach orphans `.children` misses.
    const prevCols = previous.columns;
    for (let i = 0, len = prevCols.length; i < len; ++i) {
        const col = prevCols[i];
        if (col.buildToken !== buildToken && col.isAlive()) {
            col.buildToken = buildToken; // _isSameCol tells it from a column this build created
            col.destroy();
        }
    }
    const prevGroups = previous.allGroups;
    for (let i = 0, len = prevGroups.length; i < len; ++i) {
        const group = prevGroups[i];
        if (group.buildToken !== buildToken && group.isAlive()) {
            group.destroy();
        }
    }
};

/** One build: the columns the matcher gave each leaf, updated or created in def order, in their groups and padding. */
class ColumnTreeBuilder implements ColumnTreePadder {
    /** The build's ids, for the hierarchy columns spliced in after it. */
    public readonly ids: ColumnIdAllocator;
    /** The hierarchy levels the build keeps; `null` without hierarchy columns. */
    public keptHierarchyLevels: KeptHierarchyLevels | null = null;
    private readonly matched: ColumnMatch;
    private readonly prevGroupsById: ReadonlyMap<string, AgProvidedColumnGroup> | undefined;
    private readonly defaultColGroupDef: Readonly<Partial<ColGroupDef>> | undefined;
    // Stateless padded groups share one colGroupDef ref; the cast is safe (padding owns its own `children`).
    private readonly paddingDef: ColGroupDef | null;
    /** The build being made, written as it goes; at depth 0 its `columnTree` is its `columns`. */
    public readonly result: ColumnTreeBuild;
    private leafIndex = 0;
    private anonymousGroupIndex = 0;
    /** Per groupId, the old groups whose definitions declared it, in build order; built on first use. */
    private priorsByGroupId: Map<string, AgProvidedColumnGroup[]> | null = null;

    public constructor(
        private readonly beans: BeanCollection,
        private readonly defs: (ColDef | ColGroupDef)[],
        private readonly primaryColumns: boolean,
        previous: ColumnTreeBuild | null,
        source: ColumnEventType,
        newColDefs: boolean,
        failure: { error: unknown } | null
    ) {
        const colModel = beans.colModel;
        const defaultColGroupDef = beans.gos.get('defaultColGroupDef');
        this.prevGroupsById = previous?.groupsById;
        this.defaultColGroupDef = defaultColGroupDef;
        const paddingDef =
            defaultColGroupDef?.groupId === undefined
                ? defaultColGroupDef
                : { ...defaultColGroupDef, groupId: undefined };
        this.paddingDef = (paddingDef ?? null) as ColGroupDef | null;
        const ids = new ColumnIdAllocator(colModel.colsById, previous?.buildToken, colModel.nextBuildToken());
        this.ids = ids;
        beans.userColsSvc?.beginBuild(ids);
        const matched = matchColumns(beans, ids, previous, defaultColGroupDef, defs);
        this.matched = matched;
        const columns: AgColumn[] = [];
        this.result = {
            defs,
            columnTree: columns,
            treeDepth: matched.treeDepth,
            columns,
            allGroups: [],
            marryChildren: false,
            groupsById: new Map(),
            colsById: new Map(),
            colsByDef: new Map(),
            colsByKey: new Map(),
            source,
            newColDefs,
            buildToken: ids.buildToken,
            wrapperCache: primaryColumns ? colModel.hierarchyWrapperCache : null,
            edit: null,
            colIds: null,
            failure,
            stateAtCommit: [],
        };
    }

    public build(): ColumnTreeBuild {
        const { defs, matched, result } = this;
        const hierarchyColSvc = this.primaryColumns ? this.beans.groupHierarchyColSvc : undefined;
        if (hierarchyColSvc?.columns.length) {
            // Before any new column or group allocates, so a kept level's id does not depend on where they sit.
            this.keptHierarchyLevels = hierarchyColSvc.reserveKeptLevels(
                matched.leafDefs,
                matched.leafClaims,
                this.ids
            );
        }
        if (matched.treeDepth === 0) {
            const columns = result.columns;
            const len = defs.length;
            for (let i = 0; i < len; ++i) {
                const col = this.buildColumn();
                if (col === undefined) {
                    continue; // removed leaf: never built
                }
                col.originalParent = null;
                columns.push(col);
            }
            return result;
        }

        if (this.prevGroupsById !== undefined) {
            this.reservePaddingChains(matched.leafClaims, null); // a first build keeps no column
            // a created column padded in its emptied group keeps that padding as a definition's column does
            const created = this.primaryColumns ? this.beans.userColsSvc?.getInstances() : undefined;
            if (created?.length) {
                this.reservePaddingChains(created, this.result.wrapperCache);
            }
        }

        const paddingDef = this.paddingDef;
        if (paddingDef) {
            this.beans.gos.validateColDef(paddingDef, '');
        }

        result.columnTree = this.buildSubtree(defs, 0, null);
        return result;
    }

    /** The next leaf: its matched column, else a new one at its key, free suffix or position; `undefined`: dropped. */
    private buildColumn(): AgColumn | undefined {
        const index = this.leafIndex++;
        const { matched, result } = this;
        const def = matched.leafDefs[index];
        if (def === null) {
            return undefined; // dropped (e.g. a column the user deleted): never built
        }
        let column = matched.leafClaims[index];
        let key = matched.leafKeys[index];
        const colId = matched.leafColIds[index];
        if (column === undefined) {
            const ids = this.ids;
            const base = colId ?? def.field;
            const id = ids.allocate(base, colId == null);
            column = _createUserColumn(this.beans, def, id, this.primaryColumns, ids.buildToken);
            if (id !== base) {
                column.markIdGenerated();
            }
        } else if (result.failure === null || column.getUserProvidedColDef() !== def) {
            // reapplied here, not on its match, so in definition order; restoring, one the aborted walk missed is kept
            const merged = this.keptHierarchyLevels?.get(column)?.mergedDef;
            column.reapplyColDef(def, result.source, merged);
            if (result.newColDefs) {
                result.stateAtCommit.push(column);
            }
        }
        if (key === undefined) {
            key = _builtKeyOf(column); // claimed apart from its key: as its definition now reads
        }
        column.builtKey = key;
        const id = column.colId;
        result.colsById.set(id, column);
        const colsByDef = result.colsByDef;
        if (!colsByDef.has(def)) {
            colsByDef.set(def, column);
        }
        if (key !== undefined) {
            const colsByKey = result.colsByKey;
            const cols = colsByKey.get(key);
            if (cols === undefined) {
                colsByKey.set(key, column);
            } else if (Array.isArray(cols)) {
                cols.push(column);
            } else {
                colsByKey.set(key, [cols, column]);
            }
        }
        if (colId != null && id !== colId) {
            this.beans.log.warn(273, { providedId: colId, usedId: id });
        }
        return column;
    }

    /** Holds and marks for reuse the padding chains of `cols` no definition's id or field claims, but the cache's. */
    private reservePaddingChains(cols: readonly (AgColumn | undefined)[], wrapperCache: ColWrapperCache | null): void {
        const ids = this.ids;
        const reserved = -ids.buildToken;
        const innermostLevel = this.matched.treeDepth - 1;
        for (let i = 0, len = cols.length; i < len; ++i) {
            const col = cols[i];
            const innermost = col?.originalParent;
            if (
                !innermost?.padding ||
                innermost.level !== innermostLevel ||
                innermost.buildToken === reserved || // shared by several leaves: reserved by the first
                wrapperCache?.has(col!)
            ) {
                continue;
            }
            let node: AgProvidedColumnGroup | null = innermost;
            while (node?.padding && !ids.isUserKey(node.groupId)) {
                node = node.originalParent;
            }
            if (node?.padding) {
                continue;
            }
            for (node = innermost; node?.padding; node = node.originalParent) {
                ids.claim(node.groupId);
            }
            innermost.buildToken = reserved;
        }
    }

    public padColumn(col: AgColumn, level: number, parent: AgProvidedColumnGroup | null): void {
        if (level >= this.matched.treeDepth) {
            col.originalParent = parent;
            return;
        }
        // a chain it shares with the column it was spliced after belongs to that column
        if (col.originalParent?.children[0] !== col || this.tryReusePaddingChain(col, level, parent, null) === null) {
            this.buildPaddedChain(level, parent, [col]);
        }
    }

    /** Reuse `col`'s padding chain up to `level` when no id in it is taken or claimed by a definition's id or field. */
    private tryReusePaddingChain(
        col: AgColumn,
        level: number,
        parent: AgProvidedColumnGroup | null,
        payload: AgColumn[] | null
    ): AgProvidedColumnGroup | null {
        const ids = this.ids;
        const buildToken = ids.buildToken;
        const innermost = col.originalParent;
        if (
            innermost === null ||
            !innermost.padding ||
            innermost.level !== this.matched.treeDepth - 1 ||
            innermost.buildToken === buildToken
        ) {
            return null;
        }
        // build() held the ids of a chain it marked: nothing in this build can have taken one since
        const reserved = innermost.buildToken === -buildToken;
        let top = innermost;
        while (true) {
            const groupId = top.groupId;
            if (!reserved && !ids.mayKeep(groupId, true)) {
                return null;
            }
            if (top.level === level) {
                break;
            }
            const up = top.originalParent;
            if (!up?.padding) {
                return null;
            }
            top = up;
        }
        const allGroups = this.result.allGroups;
        // Outermost first, as a new chain is listed: the group state keeps its order across a rebuild.
        for (let node = top; ; node = node.children[0] as AgProvidedColumnGroup) {
            node.buildToken = buildToken;
            if (!reserved) {
                ids.claim(node.groupId);
            }
            allGroups.push(node);
            if (node === innermost) {
                break;
            }
        }
        top.originalParent = parent;
        if (payload !== null) {
            innermost.setChildren(payload);
        } else if (innermost.children.length !== 1) {
            innermost.setChildren([col]); // it was shared: the others left
        }
        return top;
    }

    /** Wrap `payload` in synthetic padded groups from `level` up to `maxDepth`; returns the OUTERMOST. */
    private buildPaddedChain(
        level: number,
        parent: AgProvidedColumnGroup | null,
        payload: AgColumn[]
    ): AgProvidedColumnGroup {
        const { ids, paddingDef } = this;
        const allGroups = this.result.allGroups;
        const treeDepth = this.matched.treeDepth;
        const context = this.beans.context;
        let outer: AgProvidedColumnGroup | undefined;
        let current: AgProvidedColumnGroup | undefined;
        for (let j = level; j < treeDepth; ++j) {
            const padded = new AgProvidedColumnGroup(paddingDef, ids.allocatePadded(), true, j);
            context.createBean(padded);
            allGroups.push(padded);
            if (current) {
                current.setChildren([padded]);
                padded.originalParent = current;
            } else {
                padded.originalParent = parent;
                outer = padded;
            }
            current = padded;
        }
        const innermost = current!;
        innermost.setChildren(payload);
        for (let i = 0, n = payload.length; i < n; ++i) {
            payload[i].originalParent = innermost;
        }
        return outer!;
    }

    /** A group def's group: the old one kept or at its groupId when reusable, else a new one with the open state of the
     *  old one paired with it or at its groupId, else of the next one declaring that groupId; its children under it. */
    private buildGroup(
        groupDef: ColGroupDef,
        level: number,
        parent: AgProvidedColumnGroup | null
    ): AgProvidedColumnGroup {
        const { beans, defaultColGroupDef, ids, result } = this;
        const userGroupId = _toColumnId(groupDef.groupId);
        const merged = _mergeGroupDef(groupDef, defaultColGroupDef);
        let prior: AgProvidedColumnGroup | undefined;
        let reused: AgProvidedColumnGroup | null;
        // the groupId declared by the old group at this groupId, `prior`, whose open state a new group takes
        let atGroupDeclared: string | null = null;
        if (userGroupId == null) {
            prior = this.matched.anonymousGroupPriors?.[this.anonymousGroupIndex++];
            reused = prior?.buildToken === ids.buildToken ? prior : null;
        } else {
            const candidate = this.prevGroupsById?.get(userGroupId);
            const previousDef = candidate?.colGroupDef;
            reused = null;
            // A claimed id is held, so a candidate is reused once; rejected, its stale `buildToken` gets it destroyed.
            if (candidate !== undefined && !ids.isClaimed(userGroupId)) {
                if (previousDef != null && _isKeptGroupDef(merged, previousDef)) {
                    reused = candidate;
                    reused.buildToken = ids.buildToken;
                    ids.claim(userGroupId);
                } else {
                    atGroupDeclared = _toColumnId(candidate.userProvidedColGroupDef?.groupId);
                    if (atGroupDeclared !== null) {
                        prior = candidate; // else the queue below gives it
                    }
                }
            }
        }
        let group: AgProvidedColumnGroup;
        if (reused) {
            // a rename alone keeps the group, its header refreshed in place as a column's is
            const renamed = merged.headerName !== reused.colGroupDef?.headerName;
            reused.level = level;
            // Refresh def ref so `getColGroupDef().children` reflects current children (excluded from compare).
            reused.colGroupDef = merged;
            group = reused;
            if (renamed) {
                // only its header cell refreshes the name, as on a header name override
                reused.dispatchGroupEvent('headerNameChanged');
            }
        } else {
            const groupId = ids.allocate(userGroupId, false);
            if (userGroupId != null && groupId !== userGroupId) {
                beans.log.warn(273, { providedId: userGroupId, usedId: groupId });
            }
            beans.gos.validateColDef(merged, groupId);
            group = new AgProvidedColumnGroup(merged, groupId, false, level);
            beans.context.createBean(group);
        }
        group.userProvidedColGroupDef = groupDef;
        group.originalParent = parent;
        // in definition order, a group before its children, as the next build matches them
        result.groupsById.set(group.groupId, group);
        if (reused === null) {
            prior = this.takeDeclaredPrior(userGroupId, prior, atGroupDeclared);
        }
        group.setChildren(this.buildSubtree(groupDef.children, level + 1, group));
        group.setExpandable();
        if (reused === null && prior !== undefined) {
            group.setExpanded(prior.expanded);
        }
        result.marryChildren ||= !!merged.marryChildren;
        result.allGroups.push(group);
        return group;
    }

    /** `prior` taken out of the queue of `atGroupDeclared`, else the next old group declaring `groupId` this build did
     *  not keep: the one whose open state a new group takes. */
    private takeDeclaredPrior(
        groupId: string | null,
        prior: AgProvidedColumnGroup | undefined,
        atGroupDeclared: string | null
    ): AgProvidedColumnGroup | undefined {
        if (atGroupDeclared !== null) {
            // it leaves the queue of the groupId its definition declared
            const queue = this.declaredPriors().get(atGroupDeclared)!;
            const at = queue.indexOf(prior!);
            if (at !== -1) {
                queue.splice(at, 1);
            }
            return prior;
        }
        if (groupId == null || this.prevGroupsById === undefined) {
            return prior;
        }
        const queue = this.declaredPriors().get(groupId);
        let next: AgProvidedColumnGroup | undefined;
        do {
            next = queue?.shift();
        } while (next?.buildToken === this.ids.buildToken); // a group this build kept lends no open state
        return next;
    }

    /** The old groups, in build order, by the `groupId` their definition declared, whatever id they got. */
    private declaredPriors(): Map<string, AgProvidedColumnGroup[]> {
        let byGroupId = this.priorsByGroupId;
        if (byGroupId === null) {
            byGroupId = new Map();
            this.priorsByGroupId = byGroupId;
            for (const old of this.prevGroupsById?.values() ?? []) {
                const declared = _toColumnId(old.userProvidedColGroupDef?.groupId);
                if (declared != null) {
                    _pushToMapArray(byGroupId, declared, old);
                }
            }
        }
        return byGroupId;
    }

    /** The next `count` leaves, all of a level, under one shared padded chain instead of one chain per col. */
    private buildPaddedLeaves(
        count: number,
        level: number,
        parent: AgProvidedColumnGroup | null
    ): (AgColumn | AgProvidedColumnGroup)[] {
        const columns = this.result.columns;
        const wrapped: AgColumn[] = [];
        // Reuse the chain only when every col still shares one innermost padding (`null` once two differ).
        let shared: AgProvidedColumnGroup | null | undefined;
        for (let i = 0; i < count; ++i) {
            const col = this.buildColumn();
            if (col === undefined) {
                continue; // removed leaf: never built
            }
            columns.push(col);
            wrapped.push(col);
            const innermost = col.originalParent;
            shared = shared === undefined || shared === innermost ? innermost : null;
        }
        if (shared === undefined) {
            return wrapped; // every leaf removed — nothing to wrap (empty array)
        }
        const reusedTop = shared ? this.tryReusePaddingChain(wrapped[0], level, parent, wrapped) : null;
        return [reusedTop ?? this.buildPaddedChain(level, parent, wrapped)];
    }

    /** The nodes `defs` build at `level` under `parent`, each leaf above the tree's depth wrapped in padding groups. */
    private buildSubtree(
        defs: (ColDef | ColGroupDef)[],
        level: number,
        parent: AgProvidedColumnGroup | null
    ): (AgColumn | AgProvidedColumnGroup)[] {
        const len = defs.length;
        const columns = this.result.columns;
        const needsPadding = level < this.matched.treeDepth;
        if (needsPadding && defs.every((def) => (def as ColGroupDef).children === undefined)) {
            return this.buildPaddedLeaves(len, level, parent);
        }
        const result: (AgColumn | AgProvidedColumnGroup)[] = [];
        for (let i = 0; i < len; ++i) {
            const def = defs[i];
            if ((def as ColGroupDef).children) {
                result.push(this.buildGroup(def as ColGroupDef, level, parent));
                continue;
            }
            const col = this.buildColumn();
            if (col === undefined) {
                continue; // removed leaf: never built
            }
            columns.push(col);
            if (needsPadding) {
                // Naked col in a mixed level — pad under its own chain to preserve def order.
                result.push(
                    this.tryReusePaddingChain(col, level, parent, null) ?? this.buildPaddedChain(level, parent, [col])
                );
            } else {
                col.originalParent = parent;
                result.push(col);
            }
        }
        return result;
    }
}
