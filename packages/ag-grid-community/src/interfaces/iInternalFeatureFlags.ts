/**
 * Behaviour enabled for internal consumers only, so it is not public API. Name each flag after the behaviour.
 *
 * @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time.
 */
export interface InternalFeatureFlags {}

/** @knipIgnore Read by `_isInternalFeatureFlagEnabled` once a flag exists */
export type InternalFeatureFlag = keyof InternalFeatureFlags;

export interface IInternalFeatureFlagsBean {
    readonly flags: Readonly<InternalFeatureFlags>;
}
