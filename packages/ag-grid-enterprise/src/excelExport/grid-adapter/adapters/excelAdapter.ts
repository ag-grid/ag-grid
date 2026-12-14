/** A conversion only. The caller owns the input and any state accumulated between calls. */
export interface ExcelAdapter<TInput, TOutput> {
    adapt(input: TInput): TOutput;
}
