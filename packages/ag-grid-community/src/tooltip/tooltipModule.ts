import { AgTooltipComponent } from 'ag-stack';

import type { _ModuleWithoutApi } from '../interfaces/iModule';
import { VERSION } from '../version';
import { PopupModule } from '../widgets/popupModule';
import tooltipCSS from './tooltip.css';
import { TooltipService } from './tooltipService';
import { TooltipSourceService } from './tooltipSourceService';

/**
 * Shows the tooltips features create themselves, such as validation messages.
 * @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time.
 */
export const TooltipCoreModule: _ModuleWithoutApi = {
    moduleName: 'TooltipCore',
    version: VERSION,
    beans: [TooltipService],
    userComponents: {
        agTooltipComponent: AgTooltipComponent,
    },
    dependsOn: [PopupModule],
    css: [tooltipCSS],
};

/**
 * @feature Tooltips
 * @colDef tooltip, tooltipField, tooltipValueGetter, headerTooltip, headerTooltipValueGetter, tooltipComponentSelector
 */
export const TooltipModule: _ModuleWithoutApi = {
    moduleName: 'Tooltip',
    version: VERSION,
    beans: [TooltipSourceService],
    userComponents: {
        agBuiltInTooltipComponent: {
            classImp: AgTooltipComponent,
            processParams: (params) => ({ ...params, value: params.text }),
        },
    },
    dependsOn: [TooltipCoreModule],
};
