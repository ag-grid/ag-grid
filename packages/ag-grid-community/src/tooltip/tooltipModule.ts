import { AgTooltipComponent } from 'ag-stack';

import type { _ModuleWithoutApi } from '../interfaces/iModule';
import { VERSION } from '../version';
import { PopupModule } from '../widgets/popupModule';
import tooltipCSS from './tooltip.css';
import { TooltipService } from './tooltipService';
import { TooltipSourceService } from './tooltipSourceService';

/**
 * @feature Tooltips
 * @colDef tooltip, tooltipField, tooltipValueGetter, headerTooltip, headerTooltipValueGetter, tooltipComponentSelector
 */
export const TooltipModule: _ModuleWithoutApi = {
    moduleName: 'Tooltip',
    version: VERSION,
    beans: [TooltipService, TooltipSourceService],
    userComponents: {
        agTooltipComponent: AgTooltipComponent,
        agBuiltInTooltipComponent: {
            classImp: AgTooltipComponent,
            processParams: (params) => ({ ...params, value: params.text }),
        },
    },
    dependsOn: [PopupModule],
    css: [tooltipCSS],
};
