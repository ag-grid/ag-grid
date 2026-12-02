import type { AgEvent, IAgEventEmitter, IEventListener } from 'ag-stack';
import { LocalEventService, _areEqual } from 'ag-stack';

import type { QueuedEventOwner } from '../columns/columnModel';
import { BeanStub } from '../context/beanStub';
import type { Column, ColumnGroupShowType, ColumnInstanceId, ProvidedColumnGroup } from '../interfaces/iColumn';
import type { AgColumn } from './agColumn';
import { getNextColInstanceId } from './agColumn';
import type { AgColumnGroup } from './agColumnGroup';
import type { ColGroupDef } from './colDef';

export function isProvidedColumnGroup(
    col: Column | ProvidedColumnGroup | string | null | undefined
): col is AgProvidedColumnGroup {
    return col instanceof AgProvidedColumnGroup;
}

export type AgProvidedColumnGroupEvent = 'expandedChanged' | 'expandableChanged' | 'headerNameChanged';
/** @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export class AgProvidedColumnGroup
    extends BeanStub<AgProvidedColumnGroupEvent>
    implements ProvidedColumnGroup, IAgEventEmitter<AgProvidedColumnGroupEvent>, QueuedEventOwner
{
    public readonly isColumn = false as const;

    public originalParent: AgProvidedColumnGroup | null;

    /** Written by {@link setChildren} only. */
    public readonly children: (AgColumn | AgProvidedColumnGroup)[];
    /** Counts the changes to the leaves under the group, which a kept header compares to follow them. */
    public leavesVersion = 0;
    public expandable = false;

    public expanded: boolean = false;

    /** The definition the user gave, before `defaultColGroupDef`; the next build matches the group by it. */
    public userProvidedColGroupDef: ColGroupDef | null = null;

    /** Most recent build token that claimed this group — detects "already used in this refresh"; negated: reserved. */
    public buildToken: number = 0;

    /** Packed `AgColumnGroup` display instances by dense per-refresh `partId` (`displayInstances[0]` is primary), lazily allocated and pruned by `columnGroupService`. */
    public displayInstances: AgColumnGroup[] | null = null;

    /** Cache previous `setExpandable` visibility so `AgColumn.setVisible` ancestor walk can stop when unchanged. */
    private lastVisible = false;

    public lastQueuedEventAt = 0;

    // stable key for framework (React) rendering and old-vs-new destroy diffing
    public readonly instanceId: ColumnInstanceId = getNextColInstanceId();

    constructor(
        public colGroupDef: ColGroupDef | null,
        public readonly groupId: string,
        public readonly padding: boolean,
        public level: number
    ) {
        super();
        this.expanded = !!colGroupDef?.openByDefault;
    }

    public getInstanceId(): ColumnInstanceId {
        return this.instanceId;
    }

    public getOriginalParent(): AgProvidedColumnGroup | null {
        return this.originalParent;
    }

    public getLevel(): number {
        return this.level;
    }

    /** Visible iff at least one child is visible. */
    public isVisible(): boolean {
        const children = this.children;
        for (let i = 0, len = children.length; i < len; ++i) {
            if (children[i].isVisible()) {
                return true;
            }
        }
        return false;
    }

    public isPadding(): boolean {
        return this.padding;
    }

    public setExpanded(expanded: boolean | undefined): boolean {
        expanded = !!expanded;
        if (this.expanded === expanded) {
            return false;
        }
        this.expanded = expanded;
        this.dispatchGroupEvent('expandedChanged');
        return true;
    }

    public isExpandable(): boolean {
        return this.expandable;
    }

    public isExpanded(): boolean {
        return this.expanded;
    }

    public getGroupId(): string {
        return this.groupId;
    }

    public getId(): string {
        return this.groupId;
    }

    public getChildren(): (AgColumn | AgProvidedColumnGroup)[] {
        return this.children;
    }

    public getColGroupDef(): ColGroupDef | null {
        return this.colGroupDef;
    }

    /** A change to a kept group's children changes the leaves of the group and of every group above it. */
    public setChildren(children: (AgColumn | AgProvidedColumnGroup)[]): void {
        const old = this.children;
        (this as { children: (AgColumn | AgProvidedColumnGroup)[] }).children = children;
        if (old !== undefined && !_areEqual(old, children)) {
            ++this.leavesVersion;
            for (let group = this.originalParent; group; group = group.originalParent) {
                ++group.leavesVersion;
            }
        }
    }

    public getLeafColumns(): AgColumn[] {
        const result: AgColumn[] = [];
        this.addLeafColumns(result);
        return result;
    }

    private addLeafColumns(leafColumns: AgColumn[]): void {
        const children = this.children;
        for (let i = 0, len = children.length; i < len; ++i) {
            const child = children[i];
            if (child.isColumn) {
                leafColumns.push(child);
            } else {
                child.addLeafColumns(leafColumns);
            }
        }
    }

    public getColumnGroupShow(): ColumnGroupShowType | undefined {
        return this.colGroupDef?.columnGroupShow;
    }

    /** Recompute child-driven expandability and return whether `AgColumn.setVisible` should continue ancestor walking. */
    public setExpandable(): boolean {
        if (this.padding) {
            return true;
        }
        const flags = walkForExpandFlags(this.children, 0);
        const expandable = flags === EXPANDABLE_ALL;
        if (this.expandable !== expandable) {
            this.expandable = expandable;
            this.dispatchGroupEvent('expandableChanged');
        }
        const visible = flags !== 0;
        if (this.lastVisible === visible) {
            return false;
        }
        this.lastVisible = visible;
        return true;
    }

    /** Raises `type`, or inside a column update queues it with the columns' events, until every column and group holds
     *  its new state. */
    public dispatchGroupEvent(type: AgProvidedColumnGroupEvent): void {
        const localEventService = this.localEventService;
        if (!localEventService?.hasListeners(type)) {
            return;
        }
        const colModel = this.beans.colModel;
        if (colModel.colUpdateDepth === 0) {
            localEventService.dispatchEvent({ type });
        } else {
            colModel.queueColEvent(this, { type });
        }
    }

    /** A group destroyed since the event was queued has dropped its listeners. */
    public raiseQueuedEvent(event: AgEvent<AgProvidedColumnGroupEvent>): void {
        if (this.isAlive()) {
            this.localEventService?.dispatchEvent(event);
        }
    }

    public __addEventListener<T extends AgProvidedColumnGroupEvent>(eventType: T, listener: IEventListener<T>): void {
        let localEventService = this.localEventService;
        if (!localEventService) {
            localEventService = new LocalEventService();
            this.localEventService = localEventService;
        }
        localEventService.addEventListener(eventType, listener);
    }
    public __removeEventListener<T extends AgProvidedColumnGroupEvent>(
        eventType: T,
        listener: IEventListener<T>
    ): void {
        this.localEventService?.removeEventListener(eventType, listener);
    }

    /** PUBLIC USE ONLY: grid code uses `__addEventListener` and `__removeEventListener`, which skip the wrapping. */
    public override addEventListener<T extends AgProvidedColumnGroupEvent>(
        eventType: T,
        userListener: IEventListener<T>,
        async?: boolean
    ): void {
        if (typeof userListener !== 'function') {
            return; // ignoring non functions for compatibility
        }
        let localEventService = this.localEventService;
        if (!localEventService) {
            localEventService = new LocalEventService();
            this.localEventService = localEventService;
        }
        // `beans` is null on a group the grid did not wire (tool panel layout copies)
        const listener =
            this.beans?.frameworkOverrides.wrapLocalListener?.(localEventService, eventType, userListener, async) ??
            userListener;
        localEventService.addEventListener(eventType, listener, async);
    }

    /** PUBLIC USE ONLY: grid code uses `__addEventListener` and `__removeEventListener`, which skip the wrapping. */
    public override removeEventListener<T extends AgProvidedColumnGroupEvent>(
        eventType: T,
        userListener: IEventListener<T>,
        async?: boolean
    ): void {
        const localEventService = this.localEventService;
        if (!localEventService) {
            return;
        }
        const listener = localEventService.listenerWrapper?.unwrap(eventType, userListener, async) ?? userListener;
        localEventService.removeEventListener(eventType, listener, async);
    }
}

// Bit flags accumulated by `walkForExpandFlags`. A group is `expandable` iff all three are set.
const FLAG_SHOWING_WHEN_OPEN = 0b001;
const FLAG_SHOWING_WHEN_CLOSED = 0b010;
const FLAG_CHANGEABLE = 0b100;
const EXPANDABLE_ALL = 0b111;

/** Bit-flag walk: short-circuits once all three flags are set. Padding groups transparent. */
const walkForExpandFlags = (items: (AgColumn | AgProvidedColumnGroup)[], flags: number): number => {
    for (let i = 0, n = items.length; i < n; ++i) {
        const item = items[i];
        if (isProvidedColumnGroup(item) && item.padding) {
            flags = walkForExpandFlags(item.children, flags);
        } else if (item.isVisible()) {
            // `getColumnGroupShow()` returns undefined for grid-generated groups (no colDef).
            const show = item.getColumnGroupShow();
            if (show === 'open') {
                flags |= FLAG_SHOWING_WHEN_OPEN | FLAG_CHANGEABLE;
            } else if (show === 'closed') {
                flags |= FLAG_SHOWING_WHEN_CLOSED | FLAG_CHANGEABLE;
            } else {
                flags |= FLAG_SHOWING_WHEN_OPEN | FLAG_SHOWING_WHEN_CLOSED;
            }
        }
        if (flags === EXPANDABLE_ALL) {
            return flags;
        }
    }
    return flags;
};
