import type {
    BeanCollection,
    ChangedPath,
    IClientSideRowModel,
    NamedBean,
    NestedDataGetter,
    RowNode,
    _GridOptionReactions,
    _GroupingResult,
    _IRowNodeGroupStage,
    _ReactionSlot,
    _RefreshModelParams,
} from 'ag-grid-community';
import { BeanStub } from 'ag-grid-community';

import { setRowNodeGroup } from '../rowGrouping/rowGroupingUtils';
import type { IRowGroupingStrategy } from './rowHierarchyUtils';

/** The group stage's reactions: its refresh, then those its strategies follow. */
const GROUP_STAGE_OPTION_REACTIONS = {
    refresh: [
        'groupAllowUnbalanced',
        'groupDefaultExpanded',
        'groupDisplayType',
        'groupHideOpenParents',
        'initialGroupOrderComparator',
        'treeData',
        'treeDataChildrenField',
        'treeDataParentIdField',
    ],
    treeData: ['treeData'],
    parentIdField: ['treeDataParentIdField'],
    childrenField: ['treeDataChildrenField'],
} satisfies _GridOptionReactions;
export type GroupStageOptionReactions = typeof GROUP_STAGE_OPTION_REACTIONS;

type GroupStrategyType = 'tree' | 'group' | 'none';

export class GroupStage<TData> extends BeanStub implements NamedBean, _IRowNodeGroupStage {
    beanName = 'groupStage' as const;

    public optionReactions: _ReactionSlot<GroupStageOptionReactions>;

    public treeData: boolean = false;
    public grouping: boolean = false;
    public active: boolean = false;
    private gosTreeData: boolean = false;
    private pivotMode: boolean = false;
    public hasTreeData: boolean = false;
    public hasRowGrouping: boolean = false;
    private needReset: boolean = false;
    private nested: boolean = false;
    private strategy: IRowGroupingStrategy<TData> | null | undefined = undefined;
    private strategyType: GroupStrategyType | undefined = undefined;
    private columnsInvalidated: boolean = false;

    public wireBeans(beans: BeanCollection): void {
        this.optionReactions = beans.syncSvc.reactions.add(GROUP_STAGE_OPTION_REACTIONS, ['rows', 'rowModel']);
    }

    public postConstruct(): void {
        const gos = this.gos;
        this.hasRowGrouping = gos.isModuleRegistered('RowGrouping');
        if (gos.isModuleRegistered('TreeData')) {
            this.hasTreeData = true;
            this.gosTreeData = gos.get('treeData');
        }
    }

    public onShowRowGroupColsSetChanged(): void {
        this.strategy?.onShowRowGroupColsSetChanged();
    }

    public invalidateGroupCols(): void {
        this.columnsInvalidated = true;
        this.strategy?.invalidateGroupCols?.();
    }

    public isRegroupOwed(): boolean {
        return this.getWantedStrategyType() !== this.strategyType || !!this.strategy?.isRegroupOwed?.();
    }

    public override destroy(): void {
        this.strategy = this.destroyBean(this.strategy);
        super.destroy();
    }

    public getNonLeaf(id: string): RowNode<TData> | undefined {
        return this.strategy?.nonLeafsById?.get(id);
    }

    public getNestedDataGetter(): NestedDataGetter<TData> | null | undefined {
        return this.getStrategy()?.nestedDataGetter;
    }

    public applyOptions(): boolean {
        const oldNestedDataGetter = this.strategy?.nestedDataGetter;
        const reactions = this.optionReactions;
        // the strategy is told only of a call that fired its reactions
        if (reactions.fired !== 0) {
            const fired = reactions.take();
            if (fired.treeData) {
                this.gosTreeData = this.gos.get('treeData') && this.hasTreeData;
                this.columnsInvalidated = true;
            }
            this.strategy?.onPropChange?.(fired);
        }
        // a strategy without nested data holds null or undefined
        return (this.getNestedDataGetter() ?? null) !== (oldNestedDataGetter ?? null);
    }

    public extractData(): TData[] {
        const rootNode = (this.beans.rowModel as IClientSideRowModel).rootNode;
        const nodes = this.nested ? rootNode?.childrenAfterGroup : rootNode?._leafs;
        if (!nodes) {
            return this.gos.get('rowData') ?? [];
        }
        const len = nodes.length;
        const result = new Array<TData>(len);
        let writeIdx = 0;
        for (let i = 0; i < len; ++i) {
            const data = nodes[i].data;
            if (data != null) {
                result[writeIdx++] = data;
            }
        }
        result.length = writeIdx;
        return result;
    }

    public prepare(rootNode: RowNode<TData>): boolean {
        const strategy = this.getStrategy();
        const nested = !!strategy?.nestedDataGetter;
        this.nested = nested;
        this.active = !!strategy;
        if (!this.needReset) {
            return false;
        }
        this.needReset = false;
        this.beans.rowDragSvc?.cancelRowDrag();
        resetGrouping(rootNode, !nested, this.beans);
        return true;
    }

    public execute(
        rootNode: RowNode<TData>,
        params: Readonly<_RefreshModelParams<TData>>,
        changedPath: ChangedPath | undefined
    ): _GroupingResult {
        return this.strategy!.execute(rootNode, params, changedPath);
    }

    public loadLeafs(node: RowNode): RowNode[] | null {
        return node.footer ? loadFooterLeafs(node) : loadRealLeafs(node);
    }

    public loadGroupData(node: RowNode<any>): Record<string, any> | null {
        const strategy = this.getStrategy();
        if (strategy) {
            return strategy.loadGroupData(node);
        }
        node._groupData = null;
        return null;
    }

    public clearNonLeafs(): void {
        this.strategy?.clearNonLeafs();
    }

    private getWantedStrategyType(): GroupStrategyType {
        if (this.isAlive()) {
            if (this.gosTreeData) {
                return 'tree';
            }
            if (this.hasRowGrouping && (this.beans.rowGroupColsSvc?.columns?.length || this.pivotMode)) {
                return 'group';
            }
        }
        return 'none';
    }

    private getStrategy(): IRowGroupingStrategy<TData> | null {
        let strategy = this.strategy;
        const pivotMode = this.beans.colModel.pivotMode;
        if (pivotMode !== this.pivotMode) {
            this.pivotMode = pivotMode;
            this.columnsInvalidated = true;
        }
        if (strategy !== undefined && !this.columnsInvalidated && this.isAlive()) {
            return strategy;
        }
        this.columnsInvalidated = false;
        const wantedType = this.getWantedStrategyType();
        if (wantedType === this.strategyType) {
            if (strategy !== undefined) {
                return strategy;
            }
            this.strategy = null;
            return null;
        }
        if (strategy) {
            this.strategy = this.destroyBean(strategy);
            this.needReset = true;
        }
        this.strategyType = wantedType;
        this.treeData = wantedType === 'tree';
        this.grouping = wantedType === 'group';
        const beans = this.beans;
        if (beans.showValuesAsSvc) {
            beans.syncSvc.changes.showValuesAsChanged(); // the header cells show what applies to the grouping
        }
        if (wantedType === 'none') {
            this.strategy = null;
            return null;
        }
        const beanName = wantedType === 'tree' ? 'treeGroupStrategy' : 'groupStrategy';
        strategy = this.beans.registry.createDynamicBean(beanName, false) ?? null;
        this.strategy = strategy && this.createBean(strategy);
        return strategy;
    }
}

const loadFooterLeafs = (node: RowNode): RowNode[] | null => {
    const sibling = node.sibling;
    if (!sibling) {
        return null;
    }
    const siblingLeafs = sibling._leafs;
    if (siblingLeafs !== undefined) {
        return siblingLeafs; // use cache if available
    }
    return loadRealLeafs(sibling); // load leafs from sibling
};

const loadRealLeafs = (node: RowNode): RowNode[] | null => {
    const childrenAfterGroup = node.childrenAfterGroup;
    const childrenAfterGroupLen = childrenAfterGroup?.length;
    node._leafs = null; // clear any previous value, we are going to recalculate
    if (!childrenAfterGroupLen) {
        return null; // no children, so no leafs
    }
    let leafs: RowNode[] | null | undefined;
    const onlyChild = childrenAfterGroupLen === 1 ? childrenAfterGroup[0] : null;
    if (onlyChild?.group && onlyChild.sourceRowIndex < 0) {
        leafs = onlyChild._leafs; // use cache if available
        if (leafs === undefined) {
            leafs = loadRealLeafs(onlyChild); // reload leafs for child
        }
    } else if (node.leafGroup) {
        leafs = childrenAfterGroup; // leafGroup means children are always leafs
    } else {
        leafs = [];
        for (let i = 0; i < childrenAfterGroupLen; ++i) {
            const child = childrenAfterGroup[i];
            if (child.sourceRowIndex >= 0) {
                leafs.push(child); // direct user provided group or leaf node
            }
            if (!child.group) {
                continue; // leaf node, so no leafs below this
            }
            let childLeafs = child._leafs;
            if (childLeafs === undefined) {
                childLeafs = loadRealLeafs(child); // reload leafs for child
            }
            if (childLeafs) {
                for (let j = 0, len = childLeafs.length; j < len; ++j) {
                    leafs.push(childLeafs[j]);
                }
            }
        }
    }
    node._leafs = leafs;
    return leafs;
};

const resetGrouping = <TData>(rootNode: RowNode<TData>, canResetTreeNode: boolean, beans: BeanCollection): void => {
    const allLeafs = rootNode._leafs!;
    const rootSibling = rootNode.sibling;
    rootNode.treeNodeFlags = 0;
    rootNode.childrenAfterGroup = allLeafs;
    rootNode.childrenMapped = null;
    rootNode._groupData = undefined;
    rootNode.aggData = null;
    if (rootSibling) {
        rootSibling.childrenAfterGroup = rootNode.childrenAfterGroup;
        rootSibling.childrenAfterAggFilter = rootNode.childrenAfterAggFilter;
        rootSibling.childrenAfterFilter = rootNode.childrenAfterFilter;
        rootSibling.childrenAfterSort = rootNode.childrenAfterSort;
        rootSibling.childrenMapped = null;
        rootSibling._groupData = undefined;
        rootSibling.aggData = null;
    }
    for (let i = 0, allLeafsLen = allLeafs.length ?? 0; i < allLeafsLen; ++i) {
        const row = allLeafs[i];
        const sibling = row.sibling;
        row._leafs = undefined;
        resetChildRowGrouping(row);
        if (sibling) {
            resetChildRowGrouping(sibling);
        }
        row.parent = rootNode;
        if (canResetTreeNode) {
            row.treeParent = null;
        }
        setRowNodeGroup(row, beans, false);
    }
    rootNode.updateHasChildren();
};

const resetChildRowGrouping = <TData>(row: RowNode<TData>): void => {
    row.key = null;
    row.treeNodeFlags = 0;
    row.allChildrenCount = null;
    row.childrenAfterGroup = null;
    row.childrenAfterAggFilter = null;
    row.childrenAfterFilter = null;
    row.childrenAfterSort = null;
    row.childrenMapped = null;
    row.level = 0;
    row._groupData = undefined;
};
