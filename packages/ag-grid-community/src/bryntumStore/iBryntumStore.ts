/** The part of a Bryntum `Store` the grid reads. Typed here so the grid has no Bryntum dependency. */
export interface IBryntumRecord {
    id: string | number;
    isSpecialRow?: boolean;
}

type DetachFn = () => void;

interface IBryntumEventSource {
    ion(listeners: Record<string, unknown>): DetachFn;
}

/** The part of a Bryntum `Store` the grid reads. Typed here so the grid has no Bryntum dependency. */
export interface IBryntumStore extends IBryntumEventSource {
    readonly records: IBryntumRecord[];
    readonly asyncEvents?: boolean;
    readonly isGrouped?: boolean;
    readonly isTree?: boolean;
    readonly masterStore?: IBryntumEventSource;
    readonly project?: Partial<IBryntumEventSource>;
    includes(record: IBryntumRecord): boolean;
    indexOf(record: IBryntumRecord): number;
}
