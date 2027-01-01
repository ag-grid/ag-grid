import type { IInnerComponent } from 'ag-stack';
import { AgInnerComponentFeature } from 'ag-stack';

import type { BeanCollection } from '../../context/context';
import type { AgEventTypeParams } from '../../events';
import type { GridOptionsWithDefaults } from '../../gridOptionsDefault';
import type { GridOptionsService } from '../../gridOptionsService';

/**
 * The grid's version of the shared feature, for hosts that are grid beans.
 * @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time.
 */
export class InnerComponentFeature<TParams, TComp extends IInnerComponent<TParams>> extends AgInnerComponentFeature<
    BeanCollection,
    GridOptionsWithDefaults,
    AgEventTypeParams,
    GridOptionsService,
    TParams,
    TComp
> {}
