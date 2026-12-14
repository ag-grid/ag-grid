/** Owns work between preparation and hand-off. Shared sessions identify the owner by its handle. */
export interface ExcelSession<TInput, TResult, THandle = void> {
    prepare(input: TInput): THandle;
    finish(handle: THandle): TResult;
}
