import { _pushToMapArray } from 'ag-stack';

import type {
    AgColumn,
    AgProvidedColumnGroup,
    ColumnTreeBuild,
    ColumnTreeEdit,
    ColumnTreePadder,
} from 'ag-grid-community';

type ColNode = { col: AgColumn; prev: ColNode; next: ColNode };

/** Concrete edit session: circular leaf list for O(1) splices + deferred {@link ColumnTreeEdit.commit}.
 *  Community sees only the opaque {@link ColumnTreeEdit}. */
interface ColumnTreeEditState extends ColumnTreeEdit {
    /** Self-linked sentinel: `.next` = first leaf, `.prev` = last; splices skip head/tail null-checks. */
    readonly node: ColNode;
    readonly byId: Map<string, ColNode>;
    /** Parents a splice touched (`null` = the forest); bounds the {@link commitEdit} rebuild. */
    readonly affectedParents: Set<AgProvidedColumnGroup | null>;
}

/** Materialise spliced `columns` from the list; at depth > 0 also rebuild touched parents' `.children`.
 *  The in-order walk yields each parent's children already ordered, so no sort; others keep theirs. */
const commitEdit = (build: ColumnTreeBuild): void => {
    // Enterprise is the sole writer of a non-null `build.edit`, so widening back to the concrete state is sound.
    const edit = build.edit as ColumnTreeEditState;
    build.colIds = edit.byId;
    const sentinel = edit.node;
    const columns: AgColumn[] = [];
    if (build.treeDepth === 0) {
        for (let node = sentinel.next; node !== sentinel; node = node.next) {
            columns.push(node.col);
        }
        build.columns = columns;
        build.columnTree = columns;
        return;
    }

    const childrenByParent = new Map<AgProvidedColumnGroup | null, (AgColumn | AgProvidedColumnGroup)[]>();
    const seenGroups = new Set<AgProvidedColumnGroup>();
    for (let node = sentinel.next; node !== sentinel; node = node.next) {
        const col = node.col;
        columns.push(col);
        let group = col.originalParent;
        while (group !== null && !seenGroups.has(group)) {
            seenGroups.add(group);
            _pushToMapArray(childrenByParent, group.originalParent, group);
            group = group.originalParent;
        }
        _pushToMapArray(childrenByParent, col.originalParent, col);
    }

    let tree = build.columnTree;
    for (const parent of edit.affectedParents) {
        const children = childrenByParent.get(parent) ?? [];
        if (parent !== null) {
            parent.setChildren(children);
        } else {
            tree = children;
        }
    }
    build.columns = columns;
    build.columnTree = tree;
};

/** Links `col` into an edit's list after `prev` and indexes it in `byId`. */
const linkAfter = (byId: Map<string, ColNode>, prev: ColNode, col: AgColumn): void => {
    const next = prev.next;
    const node: ColNode = { col, prev, next };
    prev.next = node;
    next.prev = node;
    byId.set(col.colId, node);
};

/** Open the edit session, seeding the circular list + colId index from the build's current leaves. */
const openEdit = (build: ColumnTreeBuild): ColumnTreeEditState => {
    const sentinel: ColNode = { col: null!, prev: null!, next: null! };
    const nodeById = new Map<string, ColNode>();
    const columns = build.columns;
    let prev: ColNode = sentinel;
    for (let i = 0, len = columns.length; i < len; ++i) {
        const node: ColNode = { col: columns[i], prev, next: sentinel };
        prev.next = node;
        nodeById.set(columns[i].colId, node);
        prev = node;
    }
    prev.next = sentinel;
    sentinel.prev = prev;
    const edit: ColumnTreeEditState = {
        node: sentinel,
        byId: nodeById,
        affectedParents: new Set(),
        commit: commitEdit,
    };
    build.edit = edit;
    return edit;
};

/** The build's column at `colId`, the spliced ones included; opens the session. */
export const getBuildColumn = (build: ColumnTreeBuild, colId: string): AgColumn | undefined =>
    ((build.edit as ColumnTreeEditState | null) ?? openEdit(build)).byId.get(colId)?.col;

/** Append `col` after `afterColId`, a column of the build (taking its group), or at top-level end. O(1), opens
 *  the session; cols sharing ONE anchor go in reverse. */
export const appendColumnToTree = (build: ColumnTreeBuild, col: AgColumn, afterColId?: string): void => {
    const edit = (build.edit as ColumnTreeEditState | null) ?? openEdit(build);
    const anchor = afterColId != null ? edit.byId.get(afterColId) : undefined;
    linkAfter(edit.byId, anchor ?? edit.node.prev, col);
    if (anchor) {
        const parent = anchor.col.originalParent;
        col.originalParent = parent;
        if (build.treeDepth > 0) {
            edit.affectedParents.add(parent);
        }
        return;
    }
    col.originalParent = null;
    const depth = build.treeDepth;
    if (depth > 0) {
        // A bare leaf among grouped columns would render at the group header's level instead of the leaf
        // level, so pad it out to the tree's depth as the service columns are.
        build.wrapperCache!.wrap(col, depth, build.buildToken);
        edit.affectedParents.add(null);
    }
};

/** The last column whose first real parent is `group`, spliced ones included, from `lastSpliced` else its own last. */
export const findLastColumnInGroup = (
    build: ColumnTreeBuild,
    group: AgProvidedColumnGroup,
    lastSpliced: AgColumn | undefined
): string | undefined => {
    const col = lastSpliced ?? lastOwnColumn(group);
    if (col === undefined) {
        return undefined;
    }
    const edit = (build.edit as ColumnTreeEditState | null) ?? openEdit(build);
    // a column spliced into the group goes right after one of its columns, so those after this one follow it
    let node = edit.byId.get(col.colId)!;
    for (let next = node.next; next !== edit.node && next.col.getFirstRealParent() === group; next = next.next) {
        node = next;
    }
    return node.col.colId;
};

/** `group`'s last column of the walk, not a subgroup's. */
const lastOwnColumn = (group: AgProvidedColumnGroup): AgColumn | undefined => {
    const children = group.children;
    for (let i = children.length - 1; i >= 0; --i) {
        let node = children[i];
        if (node.isColumn) {
            return node;
        }
        if (node.padding) {
            while (!node.isColumn) {
                node = node.children[node.children.length - 1]; // a padding chain holds columns at its innermost
            }
            return node;
        }
    }
    return undefined;
};

/** Make `col` the last child of `group`, which has no column of its own, padded by `padder` to leaf level. */
export const appendColumnToEmptyGroup = (
    build: ColumnTreeBuild,
    padder: ColumnTreePadder,
    col: AgColumn,
    group: AgProvidedColumnGroup
): void => {
    const nextLeaf = firstColumnAfter(build.columnTree, group);
    if (build.wrapperCache!.has(col)) {
        col.originalParent = null; // its top-level padding, which this build drops: never a group's to reuse
    }
    padder.padColumn(col, group.level + 1, group);
    const edit = (build.edit as ColumnTreeEditState | null) ?? openEdit(build);
    const next = nextLeaf === undefined ? edit.node : edit.byId.get(nextLeaf.colId)!;
    linkAfter(edit.byId, next.prev, col);
    edit.affectedParents.add(group);
};

/** The first column of the walk after `group`'s subtree. */
const firstColumnAfter = (
    tree: (AgColumn | AgProvidedColumnGroup)[],
    group: AgProvidedColumnGroup
): AgColumn | undefined => {
    for (let node: AgProvidedColumnGroup | null = group; node !== null; node = node.originalParent) {
        const siblings = node.originalParent?.children ?? tree;
        for (let i = siblings.indexOf(node) + 1, len = siblings.length; i < len; ++i) {
            const col = firstColumnOf(siblings[i]);
            if (col !== undefined) {
                return col;
            }
        }
    }
    return undefined;
};

const firstColumnOf = (node: AgColumn | AgProvidedColumnGroup): AgColumn | undefined => {
    if (node.isColumn) {
        return node;
    }
    const children = node.children;
    for (let i = 0, len = children.length; i < len; ++i) {
        const col = firstColumnOf(children[i]);
        if (col !== undefined) {
            return col;
        }
    }
    return undefined;
};

/** Prepend service/hierarchy `cols`, each wrapped to current depth so a bare leaf renders at leaf level.
 *  Back-to-front so the list ends in `cols` order; lazily opens the session, no-op when empty. */
export const prependWrappedColumnsToTree = (build: ColumnTreeBuild, cols: AgColumn[]): void => {
    const len = cols.length;
    if (len === 0) {
        return;
    }
    const edit = (build.edit as ColumnTreeEditState | null) ?? openEdit(build);
    const sentinel = edit.node;
    const nodeById = edit.byId;
    const wrapperCache = build.wrapperCache!;
    const depth = build.treeDepth;
    const buildToken = build.buildToken;
    for (let i = len - 1; i >= 0; --i) {
        const col = cols[i];
        col.buildToken = buildToken;
        wrapperCache.wrap(col, depth, buildToken);
        linkAfter(nodeById, sentinel, col);
    }
    // Only root gains a front child (the top wrapper); `wrap` links each chain's inner children.
    if (depth > 0) {
        edit.affectedParents.add(null);
    }
};
