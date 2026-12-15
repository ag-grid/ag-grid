/** A conversion only. The caller owns the input and any state accumulated between calls. */
export interface ExcelAdapter<TInput, TOutput> {
    adapt(input: TInput): TOutput;
}

/** Owns work between preparation and hand-off. Shared sessions identify the owner by its handle. */
export interface ExcelSession<TInput, TResult, THandle = void> {
    prepare(input: TInput): THandle;
    finish(handle: THandle): TResult;
}
