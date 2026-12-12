import type { ParsedBindings } from '../types';

/**
 * Where a `setGridOption` call runs. `moduleScope` and `gridOptionCallback` cover calls that fit
 * none of the other kinds: top-level statements, and non-event grid option functions such as `action`.
 */
export type GridOptionUpdateCallSiteKind =
    'onGridReady' | 'dataFetchCallback' | 'eventHandler' | 'externalFunction' | 'moduleScope' | 'gridOptionCallback';

export interface GridOptionUpdateCallSite {
    kind: GridOptionUpdateCallSiteKind;
    /** Name of the innermost named function or grid option property containing the call. */
    functionName?: string;
    /** Kinds of the outer call sites, innermost first, e.g. a fetch callback inside `onGridReady`. */
    enclosing?: GridOptionUpdateCallSiteKind[];
}

/** One `api.setGridOption(option, value)` call in an example's `main.ts`. */
export interface GridOptionUpdate {
    /** The option name, or `null` when the first argument is not a string literal. */
    option: string | null;
    optionExpression: string;
    value: string;
    receiver: string;
    callSite: GridOptionUpdateCallSite;
    /** Source offsets of the call expression in the parsed entry file. */
    start: number;
    end: number;
}

/**
 * The single model each framework emitter reads. Fetch and handler bodies are still source text on
 * `bindings`; later emitters move them onto typed nodes alongside `gridOptionUpdates`.
 */
export interface ExampleModel {
    bindings: ParsedBindings;
    gridOptionUpdates: GridOptionUpdate[];
    entryFile: string;
    exampleName: string;
}

export function buildExampleModel(bindings: ParsedBindings, entryFile: string): ExampleModel {
    return {
        bindings,
        gridOptionUpdates: bindings.gridOptionUpdates,
        entryFile,
        exampleName: bindings.exampleName,
    };
}
