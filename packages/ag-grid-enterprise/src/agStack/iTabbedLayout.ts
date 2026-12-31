import type { AfterGuiAttachedParams, AgPromise } from 'ag-stack';

/** @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export interface AgTabbedLayoutParams<TContainerType extends string> {
    items: AgTabbedItem<TContainerType>[];
    cssClass?: string;
    keepScrollPosition?: boolean;
    onItemClicked?: (event: { item: AgTabbedItem<TContainerType> }) => void;
    onActiveItemClicked?: () => void;
    suppressFocusBodyOnOpen?: boolean;
    suppressTrapFocus?: boolean;
    enableCloseButton?: boolean;
    closeButtonAriaLabel?: string;
    onCloseClicked?: () => void;
}

/** @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export interface AgTabbedItem<TContainerType extends string> {
    title: Element;
    titleLabel: string;
    bodyPromise: AgPromise<HTMLElement>;
    name: string;
    getScrollableContainer?: () => HTMLElement;
    afterAttachedCallback?: (params: AfterGuiAttachedParams<TContainerType>) => void;
    afterDetachedCallback?: () => void;
}
