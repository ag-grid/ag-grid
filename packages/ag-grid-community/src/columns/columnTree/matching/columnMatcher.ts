import { _pushToMapArray } from 'ag-stack';

import type { BeanCollection } from '../../../context/context';
import type { AgColumn } from '../../../entities/agColumn';
import type { AgProvidedColumnGroup } from '../../../entities/agProvidedColumnGroup';
import type { ColDef, ColGroupDef } from '../../../entities/colDef';
import type { IUserColumnsService } from '../../../interfaces/iUserColumns';
import { _mergedEqual } from '../../../utils/mergeDeep';
import { _toColumnId } from '../../columnUtils';
import type { ColumnTreeBuild } from '../columnTreeBuilder';
import type { ColumnIdAllocator } from './columnIdAllocator';

/** Per leaf of the definitions, depth first, its definition (`null`: removed by the user) and the old column it takes. */
export interface ColumnMatch {
    readonly leafDefs: readonly (ColDef | null)[];
    readonly leafClaims: readonly (AgColumn | undefined)[];
    /** Its colId as text (`null`: none or removed). */
    readonly leafColIds: readonly (string | null)[];
    /** Its column's key in `colsByKey`; `undefined`: removed, or claimed apart from its key, read once reapplied. */
    readonly leafKeys: readonly (string | null | undefined)[];
    readonly treeDepth: number;
    /** Per group without groupId, in definition order: the old group it keeps (stamped with the build's token), else
     *  the one whose open state it takes; `null` without old groups. */
    readonly anonymousGroupPriors: readonly (AgProvidedColumnGroup | undefined)[] | null;
}

/** A group without groupId of the new definitions. */
interface AnonymousGroup {
    readonly def: ColGroupDef;
    readonly leafStart: number;
    /** Set once its children are walked. */
    leafEnd: number;
}

/** A key's definitions left and its columns left, each in order. */
interface KeyEntry {
    readonly leaves: number[];
    readonly cols: AgColumn[];
    /** A column outside the definitions holds one of the key's ids. */
    held: boolean;
}

/** Each leaf's old column and each groupId-less group's old group, by the rules of columnMatcher.md; `ids` learns the
 *  declared ids, fields and padding start. */
export const matchColumns = (
    beans: BeanCollection,
    ids: ColumnIdAllocator,
    previous: ColumnTreeBuild | null,
    defaultColGroupDef: Partial<ColGroupDef> | undefined,
    defs: (ColDef | ColGroupDef)[]
): ColumnMatch => {
    const userColsSvc = beans.userColsSvc;
    // the common grid has no user columns
    const matcher = new LeafMatcher(ids, previous, userColsSvc?.hasUserColumns() ? userColsSvc : undefined);
    matcher.walk(defs, 0, matcher.top);
    ids.learn(matcher.declared, matcher.fields, matcher.positional);
    const { leafDefs, leafClaims, leafColIds, leafKeys, treeDepth, anonymousGroups } = matcher;
    if (previous === null) {
        return { leafDefs, leafClaims, leafColIds, leafKeys, treeDepth, anonymousGroupPriors: null };
    }
    if (matcher.ruleTwoLeaves.length !== 0) {
        matcher.matchLeaves(previous);
    }
    const groupsById = previous.groupsById;
    const anonymousGroupPriors =
        anonymousGroups.length !== 0 && groupsById.size !== 0
            ? matchGroups(ids, groupsById, defaultColGroupDef, anonymousGroups, leafClaims)
            : null;
    return { leafDefs, leafClaims, leafColIds, leafKeys, treeDepth, anonymousGroupPriors };
};

/** One match of the leaves: what the walk of the definitions finds per leaf, then rule 1 and rule 2. */
class LeafMatcher {
    public readonly leafDefs: (ColDef | null)[] = [];
    public readonly leafClaims: (AgColumn | undefined)[] = [];
    public readonly leafColIds: (string | null)[] = [];
    public readonly leafKeys: (string | null | undefined)[] = [];
    /** Per leaf, its groups as one interned node (only with previous columns, for rule 2). */
    private readonly leafPlaces: Interned[] = [];
    /** The leaves rule 1 leaves to rule 2. */
    public readonly ruleTwoLeaves: number[] = [];
    public readonly anonymousGroups: AnonymousGroup[] = [];
    public readonly top: Interned = new Map();
    /** What the definitions declare, which `ids` learns once they are walked. */
    public readonly declared = new Set<string>();
    public readonly fields = new Set<string>();
    public positional = 0;
    public treeDepth = 0;
    private readonly classes: Interned = new Map();
    /** Per definition, the node of the values it sets. */
    private readonly valuesOf = new Map<ColDef, Interned>();
    constructor(
        private readonly ids: ColumnIdAllocator,
        private readonly previous: ColumnTreeBuild | null,
        private readonly userColsSvc: IUserColumnsService | undefined
    ) {}

    public walk(children: (ColDef | ColGroupDef)[], depth: number, place: Interned): void {
        for (let i = 0, len = children.length; i < len; ++i) {
            const def = children[i];
            if ((def as ColGroupDef).children) {
                this.walkGroup(def as ColGroupDef, depth, place);
            } else {
                this.addLeaf(def as ColDef, place);
            }
        }
    }

    private walkGroup(groupDef: ColGroupDef, depth: number, place: Interned): void {
        const groupId = _toColumnId(groupDef.groupId);
        if (groupId == null) {
            ++this.positional;
        } else {
            this.declared.add(groupId);
        }
        this.treeDepth = Math.max(this.treeDepth, depth + 1);
        const previous = this.previous;
        const anonymous: AnonymousGroup | null =
            previous !== null && groupId == null
                ? { def: groupDef, leafStart: this.leafDefs.length, leafEnd: 0 }
                : null;
        if (anonymous !== null) {
            this.anonymousGroups.push(anonymous);
        }
        this.walk(
            groupDef.children,
            depth + 1,
            previous === null ? place : placeIn(place, groupId, groupDef.headerName)
        );
        if (anonymous !== null) {
            anonymous.leafEnd = this.leafDefs.length;
        }
    }

    private addLeaf(def: ColDef, place: Interned): void {
        const override = this.userColsSvc?.overrideFor(def);
        const leafDef = override === undefined ? def : override;
        const leaf = this.leafDefs.length;
        this.leafDefs.push(leafDef);
        this.leafPlaces.push(place);
        this.leafClaims.push(undefined);
        if (leafDef === null) {
            this.leafColIds.push(null);
            this.leafKeys.push(undefined);
            return;
        }
        const colId = _toColumnId(leafDef.colId);
        const field = leafDef.field;
        this.leafColIds.push(colId);
        this.leafKeys.push(keyOf(colId, field));
        const previous = this.previous;
        if (colId != null) {
            if (previous !== null) {
                this.matchById(leaf, colId, previous);
            }
            this.declared.add(colId);
            return;
        }
        if (field == null) {
            ++this.positional;
        } else {
            this.fields.add(field);
        }
        if (previous !== null) {
            this.ruleTwoLeaves.push(leaf);
        }
    }

    /** Rule 1: the column of its colId, else rule 2 when a definition before it or a column outside them holds it. */
    private matchById(leaf: number, colId: string, previous: ColumnTreeBuild): void {
        const ids = this.ids;
        const col = previous.colsById.get(colId);
        if (col !== undefined && isAvailable(col, ids)) {
            this.claim(leaf, col);
            if (col.isIdGenerated()) {
                this.leafKeys[leaf] = undefined; // a suffix or number, not made from its colId
            }
        } else if (this.declared.has(colId) || ids.isTaken(colId)) {
            this.ruleTwoLeaves.push(leaf);
        }
    }

    private claim(i: number, col: AgColumn): void {
        this.leafClaims[i] = col;
        this.ids.claimColumn(col);
    }

    /** Rule 2 of columnMatcher.md, for the leaves rule 1 left. */
    public matchLeaves(previous: ColumnTreeBuild): void {
        this.claimSameObjects(previous);
        const byKey = this.leftByKey(previous);
        for (const [key, entry] of byKey) {
            this.pairAlike(key, entry);
        }
        // the rest of a key pairs in order when as many are left, else gets new columns
        for (const [key, entry] of byKey) {
            this.pairInOrder(key, entry);
        }
    }

    /** The same object keeps its column, whatever its key is now. */
    private claimSameObjects(previous: ColumnTreeBuild): void {
        const { ruleTwoLeaves, leafDefs, ids } = this;
        for (let r = 0, len = ruleTwoLeaves.length; r < len; ++r) {
            const i = ruleTwoLeaves[r];
            const def = leafDefs[i]!;
            const same = previous.colsByDef.get(def);
            if (same !== undefined && same.buildToken !== ids.buildToken && canTake(same, ids, def)) {
                this.claim(i, same);
                this.leafKeys[i] = undefined; // keyed as the id it keeps was made: _builtKeyOf reads it
            }
        }
    }

    /** Per key, the leaves left and the old columns of that key no leaf took. */
    private leftByKey(previous: ColumnTreeBuild): Map<string | null, KeyEntry> {
        const { ruleTwoLeaves, leafClaims, ids } = this;
        const buildToken = ids.buildToken;
        const byKey = new Map<string | null, KeyEntry>();
        for (let r = 0, len = ruleTwoLeaves.length; r < len; ++r) {
            const i = ruleTwoLeaves[r];
            if (leafClaims[i] !== undefined) {
                continue;
            }
            const key = this.leafKeys[i] as string | null;
            let entry = byKey.get(key);
            if (entry === undefined) {
                entry = { leaves: [], cols: [], held: false };
                const found = previous.colsByKey.get(key) ?? [];
                for (const col of Array.isArray(found) ? found : [found]) {
                    if (col.buildToken === buildToken) {
                        continue;
                    }
                    if (canTake(col, ids)) {
                        entry.cols.push(col);
                    } else {
                        // a column outside the definitions holding one of the key's ids misaligns its other columns
                        entry.held ||= ids.isTaken(col.colId);
                    }
                }
                byKey.set(key, entry);
            }
            entry.leaves.push(i);
        }
        return byKey;
    }

    /** Pairs a key's definitions and columns alike, per headerName. */
    private pairAlike(key: string | null, { leaves, cols, held }: KeyEntry): void {
        if (leaves.length === 1 && cols.length === 1 && key !== null && !held) {
            this.claim(leaves[0], cols[0]); // as the in-order step would
            return;
        }
        // a headerName is in every class, so each pairs apart; with none, only by values
        const headings = new Map<string | null, { news: number[]; olds: AgColumn[] }>();
        for (const i of leaves) {
            headingOf(headings, headerOf(this.leafDefs[i]!.headerName)).news.push(i);
        }
        for (const col of cols) {
            headingOf(headings, headerOf(col.userProvidedColDef!.headerName)).olds.push(col);
        }
        for (const [header, { news, olds }] of headings) {
            if (header !== null && news.length === 1 && olds.length === 1) {
                this.claim(news[0], olds[0]); // as pass 3 would
            } else if (news.length !== 0 && olds.length !== 0) {
                this.pairHeading(news, olds, header === null ? 2 : 4);
            }
        }
    }

    /** A definition's class at `pass`: same values in the same groups, same values, same groups, any. */
    private classOf(def: ColDef, place: Interned, pass: number): Interned {
        if (pass >= 2) {
            return pass === 2 ? place : this.classes;
        }
        let node = this.valuesOf.get(def);
        if (node === undefined) {
            node = internValues(childOf(this.classes, VALUES), def);
            this.valuesOf.set(def, node);
        }
        return pass === 0 ? childOf(childOf(node, PLACE), place) : node;
    }

    /** Pairs, in order within each class, the definitions and columns of one headerName (`passes`: 2 for none). */
    private pairHeading(news: number[], olds: AgColumn[], passes: number): void {
        const { leafDefs, leafPlaces, leafClaims } = this;
        const buildToken = this.ids.buildToken;
        const top = this.top;
        const placesOf = olds.map((col) => groupPlaceOf(col.originalParent, top));
        // where they agree from the start, pass 0 pairs each with the one at its index: no class to intern
        let k = 0;
        while (
            k < news.length &&
            k < olds.length &&
            leafPlaces[news[k]] === placesOf[k] &&
            sameValuesBut(leafDefs[news[k]]!, olds[k].userProvidedColDef!, null)
        ) {
            this.claim(news[k], olds[k]);
            ++k;
        }
        for (let pass = 0; pass < passes; ++pass) {
            const colsOf = new Map<Interned, AgColumn[]>();
            for (let j = 0; j < olds.length; ++j) {
                if (olds[j].buildToken === buildToken) {
                    continue;
                }
                _pushToMapArray(colsOf, this.classOf(olds[j].userProvidedColDef!, placesOf[j], pass), olds[j]);
            }
            if (colsOf.size === 0) {
                return;
            }
            const used = new Map<Interned, number>();
            for (const i of news) {
                if (leafClaims[i] !== undefined) {
                    continue;
                }
                const cls = this.classOf(leafDefs[i]!, leafPlaces[i], pass);
                const next = used.get(cls) ?? 0;
                const col = colsOf.get(cls)?.[next];
                if (col !== undefined) {
                    used.set(cls, next + 1);
                    this.claim(i, col);
                }
            }
        }
    }

    /** A key's definitions and columns left pair in order when as many are left; without a key, only a rename. */
    private pairInOrder(key: string | null, { leaves, cols, held }: KeyEntry): void {
        if (held) {
            return;
        }
        const { leafDefs, leafClaims } = this;
        const buildToken = this.ids.buildToken;
        const news = leaves.filter((i) => leafClaims[i] === undefined);
        const olds = cols.filter((col) => col.buildToken !== buildToken);
        if (news.length !== olds.length) {
            return;
        }
        for (let k = 0; k < news.length; ++k) {
            const i = news[k];
            // a definition differing in other values is another column
            if (key !== null || sameValuesBut(leafDefs[i]!, olds[k].userProvidedColDef!, 'headerName')) {
                this.claim(i, olds[k]);
            }
        }
    }
}

const headingOf = (
    headings: Map<string | null, { news: number[]; olds: AgColumn[] }>,
    header: string | null
): { news: number[]; olds: AgColumn[] } => {
    let heading = headings.get(header);
    if (heading === undefined) {
        heading = { news: [], olds: [] };
        headings.set(header, heading);
    }
    return heading;
};

/** A node of interned sequences, one tree per match: equal sequences of values (as Map keys) reach the same node. */
type Interned = Map<unknown, Interned>;

const childOf = (node: Interned, value: unknown): Interned => {
    let child = node.get(value);
    if (child === undefined) {
        child = new Map();
        node.set(value, child);
    }
    return child;
};

/** Orders distinct keys, never equal, by their UTF-16 code units. */
const byCodeUnits = (a: string, b: string): number => (a < b ? -1 : 1);

/** The node of the values a definition sets, a function or object only as set. */
const internValues = (root: Interned, def: ColDef): Interned => {
    const record = def as Record<string, unknown>;
    const props = Object.keys(record).sort(byCodeUnits);
    let node = root;
    for (let p = 0, len = props.length; p < len; ++p) {
        const value = record[props[p]];
        if (value != null) {
            node = childOf(childOf(node, props[p]), isRef(value) ? SET : value);
        }
    }
    return node;
};

/** The place one group below `above`: by its groupId, else its headerName. */
const placeIn = (above: Interned, groupId: string | null, headerName: string | null | undefined): Interned =>
    groupId != null ? childOf(childOf(above, ID), groupId) : childOf(childOf(above, HEADER), headerOf(headerName));

/** The place of the columns of `group`, padding skipped. */
const groupPlaceOf = (group: AgProvidedColumnGroup | null, top: Interned): Interned => {
    if (group === null) {
        return top;
    }
    const above = groupPlaceOf(group.originalParent, top);
    const def = group.userProvidedColGroupDef;
    return group.padding ? above : placeIn(above, _toColumnId(def?.groupId), def?.headerName);
};

/** Per new group without groupId, in definition order, the old group it takes (stamped when kept). */
const matchGroups = (
    ids: ColumnIdAllocator,
    groupsById: ReadonlyMap<string, AgProvidedColumnGroup>,
    defaultColGroupDef: Partial<ColGroupDef> | undefined,
    groups: readonly AnonymousGroup[],
    leafClaims: readonly (AgColumn | undefined)[]
): (AgProvidedColumnGroup | undefined)[] => {
    const count = groups.length;
    const priors: (AgProvidedColumnGroup | undefined)[] = new Array(count).fill(undefined);
    const olds: AgProvidedColumnGroup[] = [];
    const byDef = new Map<ColGroupDef, AgProvidedColumnGroup>();
    for (const old of groupsById.values()) {
        const def = old.userProvidedColGroupDef;
        if (def === null || def.groupId != null) {
            continue;
        }
        olds.push(old);
        if (!byDef.has(def)) {
            byDef.set(def, old);
        }
    }
    const taken = new Set<AgProvidedColumnGroup>();
    const counts = new Map<AgProvidedColumnGroup, number>();
    const take = (k: number, old: AgProvidedColumnGroup | undefined): void => {
        if (old === undefined || priors[k] !== undefined || taken.has(old)) {
            return;
        }
        priors[k] = old;
        taken.add(old);
    };
    for (let k = 0; k < count; ++k) {
        take(k, byDef.get(groups[k].def));
    }
    // inner groups first: the group of their header above a matched column of theirs
    for (let k = count - 1; k >= 0; --k) {
        take(k, priors[k] ?? holderOf(groups[k], headerOf(groups[k].def.headerName), leafClaims, taken, counts));
    }
    const byHeader = new Map<string | null, AgProvidedColumnGroup[]>();
    for (let j = olds.length - 1; j >= 0; --j) {
        const old = olds[j];
        if (taken.has(old)) {
            continue;
        }
        _pushToMapArray(byHeader, headerOf(old.userProvidedColGroupDef!.headerName), old);
    }
    for (let k = 0; k < count; ++k) {
        take(k, priors[k] ?? byHeader.get(headerOf(groups[k].def.headerName))?.pop());
    }
    for (let k = count - 1; k >= 0; --k) {
        take(k, priors[k] ?? holderOf(groups[k], undefined, leafClaims, taken, counts));
    }
    // the groups left: by position, when as many are left on each side
    const leftOlds = olds.filter((old) => !taken.has(old));
    let leftNews = 0;
    for (let k = 0; k < count; ++k) {
        leftNews += priors[k] === undefined ? 1 : 0;
    }
    for (let k = 0, j = 0; leftNews === leftOlds.length && k < count; ++k) {
        if (priors[k] !== undefined) {
            continue;
        }
        take(k, leftOlds[j++]);
    }
    const buildToken = ids.buildToken;
    for (let k = 0; k < count; ++k) {
        const prior = priors[k];
        if (prior === undefined) {
            continue;
        }
        const id = prior.groupId;
        const merged = _mergeGroupDef(groups[k].def, defaultColGroupDef);
        if (ids.mayKeep(id, true) && _isKeptGroupDef(merged, prior.colGroupDef!)) {
            prior.buildToken = buildToken;
            ids.claim(id);
        }
    }
    return priors;
};

/** The innermost old group left (of `header`, unless `undefined`) holding most of `group`'s matched columns. */
const holderOf = (
    group: AnonymousGroup,
    header: string | null | undefined,
    leafClaims: readonly (AgColumn | undefined)[],
    taken: ReadonlySet<AgProvidedColumnGroup>,
    counts: Map<AgProvidedColumnGroup, number>
): AgProvidedColumnGroup | undefined => {
    counts.clear();
    let best: AgProvidedColumnGroup | undefined;
    let bestCount = 0;
    for (let i = group.leafStart, end = group.leafEnd; i < end; ++i) {
        for (let node = leafClaims[i]?.originalParent ?? null; node !== null; node = node.originalParent) {
            const def = node.userProvidedColGroupDef;
            const fits = def !== null && def.groupId == null && !taken.has(node);
            if (!fits || (header !== undefined && headerOf(def.headerName) !== header)) {
                continue;
            }
            const count = (counts.get(node) ?? 0) + 1;
            counts.set(node, count);
            if (count > bestCount || (count === bestCount && best !== undefined && node.level > best.level)) {
                best = node;
                bestCount = count;
            }
        }
    }
    return best;
};

const isRef = (value: unknown): boolean => value !== null && (typeof value === 'function' || typeof value === 'object');

/** Whether two definitions set the same values but `except`, functions and objects as set, as internValues reads them. */
const sameValuesBut = (a: ColDef, b: ColDef, except: string | null): boolean => {
    const x = a as Record<string, unknown>;
    const y = b as Record<string, unknown>;
    for (const prop of Object.keys(x)) {
        const value = x[prop];
        if (prop !== except && value != null && (isRef(value) ? !isRef(y[prop]) : value !== y[prop])) {
            return false;
        }
    }
    return Object.keys(y).every((prop) => prop === except || y[prop] == null || x[prop] != null);
};

/** Whether two definitions have the same headerName, or both none and the same other values. */
const sameHeading = (a: ColDef, b: ColDef): boolean => {
    const header = headerOf(a.headerName);
    return header === headerOf(b.headerName) && (header !== null || sameValuesBut(a, b, 'headerName'));
};

const headerOf = (header: string | null | undefined): string | null =>
    header == null || header === '' ? null : header;

/** Whether a matched group's definition is its old one but `children` and `headerName`: kept, renamed if need be. */
export const _isKeptGroupDef = (merged: ColGroupDef, previousDef: ColGroupDef): boolean => {
    const groupId = merged.groupId;
    const previousGroupId = previousDef.groupId;
    // a groupId given as a number keeps its group as its text
    if (groupId !== previousGroupId && _toColumnId(previousGroupId) !== _toColumnId(groupId)) {
        return false;
    }
    return setsSameProperties(merged, previousDef);
};

/** Whether `a` and `b` set equal values to the same keys but `children`, `headerName` and `groupId`; null is unset. */
const setsSameProperties = (a: object, b: object): boolean => {
    const aRecord = a as Record<string, unknown>;
    const bRecord = b as Record<string, unknown>;
    // each property `a` sets is equal in `b`, so `b` setting no more sets the same ones
    let setCount = 0;
    const aKeys = Object.keys(aRecord);
    for (let i = 0, len = aKeys.length; i < len; ++i) {
        const key = aKeys[i];
        const value = aRecord[key];
        if (value != null && isComparedGroupKey(key)) {
            if (!_mergedEqual(value, bRecord[key])) {
                return false;
            }
            ++setCount;
        }
    }
    const bKeys = Object.keys(bRecord);
    for (let i = 0, len = bKeys.length; i < len; ++i) {
        const key = bKeys[i];
        if (bRecord[key] != null && isComparedGroupKey(key) && --setCount < 0) {
            return false;
        }
    }
    return true;
};

const isComparedGroupKey = (key: string): boolean => key !== 'children' && key !== 'headerName' && key !== 'groupId';

/** Markers in interned sequences. */
const VALUES = {};
const PLACE = {};
const ID = {};
const HEADER = {};
/** What a function or object is alike by: only that it is set. */
const SET = {};

/** Whether no leaf took `col`, no column outside the last build holds its id, and its source column (a pivot result
 *  column's value column) lives. */
const isAvailable = (col: AgColumn, ids: ColumnIdAllocator): boolean =>
    !ids.isTaken(col.colId) && col.pivotValueColumn?.isAlive() !== false;

/** Whether `col` is available and no definition now declares its id or makes it from its field, but `ownDef`. */
const canTake = (col: AgColumn, ids: ColumnIdAllocator, ownDef?: ColDef): boolean =>
    ids.mayKeepColumn(col, ownDef?.field) && col.pivotValueColumn?.isAlive() !== false;

/** The mark starting a key made from a colId that is not the definition's field too. */
const COL_ID_MARK = '\0';

/** A definition's key from its colId as text and field: the colId, marked unless it is the field, else the field. */
const keyOf = (colId: string | null | undefined, field: string | undefined): string | null => {
    if (colId == null) {
        return field ?? null;
    }
    return colId === field ? field : COL_ID_MARK + colId;
};

/** The key of the definition that built `col`, if its id was made from it (`undefined`: only its object finds it). */
export const _builtKeyOf = (col: AgColumn): string | null | undefined => {
    const id = col.colId;
    let base = id;
    if (col.isIdGenerated()) {
        const suffix = id.lastIndexOf('_');
        if (suffix === -1) {
            return null; // a number: no colId or field of the user's built it, whatever its column types gave
        }
        base = id.slice(0, suffix);
    }
    const def = col.colDef; // as built: an edit in place of the user's object since does not move the key
    if (_toColumnId(def.colId) === base) {
        // as keyOf: a field from defaultColDef or a column type does not unmark the colId
        return def.field === base && col.isOwnField() ? base : COL_ID_MARK + base;
    }
    // a colId from defaultColDef or a column type, which allocation does not read: the field made the id
    return def.field === base ? def.field : undefined;
};

/** Whether the matching rules pair `current`'s definition with `prev`, the column that had its id (for maintainColumnOrder). */
export const _isMatchedAtId = (prev: AgColumn, current: AgColumn): boolean => {
    const def = current.userProvidedColDef;
    const prevDef = prev.userProvidedColDef;
    if (prev.colKind !== current.colKind || def === null || prevDef === null || def === prevDef) {
        return prev.colKind === current.colKind && def === prevDef; // generated columns: the caller judged their sources
    }
    const colId = _toColumnId(def.colId);
    const key = keyOf(colId, def.field);
    const prevKey = prev.builtKey;
    if (key === null) {
        return prevKey === null && sameHeading(prevDef, def);
    }
    return key === prevKey || colId === prev.colId;
};

/** A group definition merged over `defaultColGroupDef`, whose groupId is no group's id, as allocation reads it. */
export const _mergeGroupDef = (def: ColGroupDef, defaultColGroupDef: Partial<ColGroupDef> | undefined): ColGroupDef => {
    const merged: ColGroupDef = { ...defaultColGroupDef, ...def };
    if (defaultColGroupDef?.groupId !== undefined) {
        merged.groupId = def.groupId;
    }
    return merged;
};
