import type {
    AgAbstractBean,
    AgBeanCollection,
    AgEvent,
    BaseEvents,
    BaseProperties,
    IPropertiesService,
    VerticalSection,
} from 'ag-stack';

/** @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export interface VirtualListDragItem<R> {
    rowIndex: number;
    position: VerticalSection;
    component: R;
}

/** @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export interface AgVirtualListDragParams<
    TBeanCollection extends AgBeanCollection<TProperties, TGlobalEvents, TCommon, TPropertiesService>,
    TProperties extends BaseProperties,
    TGlobalEvents extends BaseEvents,
    TCommon,
    TPropertiesService extends IPropertiesService<TProperties>,
    TDragSourceType extends number,
    TParentComponent,
    TChildComponent,
    TDragValue,
    TDragStartEvent extends AgEvent,
    TDragEndEvent extends AgEvent,
> {
    dragSourceType: TDragSourceType;
    getCurrentDragValue: (listItemDragStartEvent: TDragStartEvent) => TDragValue;
    isMoveBlocked: (currentDragValue: TDragValue | null) => boolean;
    getNumRows: (comp: TParentComponent) => number;
    moveItem: (
        currentDragValue: TDragValue | null,
        lastHoveredListItem: VirtualListDragItem<TChildComponent> | null
    ) => void;
    addListeners: (
        parent: AgAbstractBean<TBeanCollection, TProperties, TGlobalEvents, TPropertiesService>,
        listItemDragStart: (event: TDragStartEvent) => void,
        listItemDragEnd: (event: TDragEndEvent) => void
    ) => void;
}
