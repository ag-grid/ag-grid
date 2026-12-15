import type { NamedBean } from '../context/bean';
import { BeanStub } from '../context/beanStub';
import type { BeanCollection } from '../context/context';
import type { AllEvents } from '../events';
import { _warnWithoutAttribution } from '../validation/logging';
import type { GridApi } from './gridApi';
import { gridApiFunctionsMap } from './gridApiFunctions';
import type { ApiFunction, ApiFunctionName } from './iApiFunction';

const defaultFns = {
    isDestroyed: () => true,
    destroy() {},
    preConstruct() {},
    postConstruct() {},
    preWireBeans() {},
    wireBeans() {},
};

const dispatchEvent = (beans: BeanCollection, event: AllEvents): void => beans.eventSvc.dispatchEvent(event);

/** API functions that return a Promise, so they still return one when their module is missing or the grid is destroyed. */
const asyncApiFunctions = new Set<ApiFunctionName>([
    'getColumnFilterInstance',
    'setColumnFilterModel',
    'exportDataAsCsv',
    'exportDataAsExcel',
    'exportMultipleSheetsAsExcel',
    'exportDataAsPdf',
]);

// We use a class for AGGridApi so in stack traces calling grid.api.xxx() if an error is thrown it will print "GridApi.xxx"
class GridApiClass {}
Reflect.defineProperty(GridApiClass, 'name', { value: 'GridApi' });

export class ApiFunctionService extends BeanStub implements NamedBean {
    beanName = 'apiFunctionSvc' as const;

    public readonly api: GridApi = new GridApiClass() as GridApi;

    private fns: {
        [key in ApiFunctionName]?: (beans: BeanCollection, ...args: any[]) => any;
    } = {
        ...defaultFns,

        // dispatchEvent is used by frameworks, also used by aligned grids to identify a grid api instance
        dispatchEvent,
    };

    private preDestroyLink: string = '';

    public constructor() {
        super();

        const { api } = this;
        for (const key of Object.keys(gridApiFunctionsMap)) {
            api[key as ApiFunctionName] = this.makeApi(key as ApiFunctionName)[key];
        }
    }

    public postConstruct(): void {
        this.preDestroyLink = this.beans.frameworkOverrides.getDocLink('grid-lifecycle/#grid-pre-destroyed');
    }

    public addFunction<TFunctionName extends ApiFunctionName>(
        functionName: TFunctionName,
        func: ApiFunction<TFunctionName>
    ): void {
        const { fns, beans } = this;
        if (fns !== defaultFns) {
            fns[functionName] = beans?.validation?.validateApiFunction(functionName, func) ?? func;
        }
    }

    private makeApi(apiName: ApiFunctionName) {
        // We return an object here to be sure the function name is properly applied,
        // in this way error stack trace are correct and gridApi.xxx.name === 'xxx'
        // This is generally faster than using Object.defineProperty(gridApi, apiName, { value: apiName, configurable: true });
        // Keep this function as light and simple as possible.
        return {
            [apiName]: (...args: any[]) => {
                const {
                    beans,
                    fns: { [apiName]: fn },
                } = this;
                if (!fn) {
                    return this.apiNotFound(apiName);
                }
                return fn(beans, ...args);
            },
        };
    }

    private apiNotFound(fnName: ApiFunctionName): Promise<undefined> | undefined {
        this.warnApiNotFound(fnName);
        return asyncApiFunctions.has(fnName) ? Promise.resolve(undefined) : undefined;
    }

    private warnApiNotFound(fnName: ApiFunctionName): void {
        const { beans, gos, preDestroyLink } = this;
        if (!beans) {
            // No grid context (grid destroyed) — genuinely unattributed.
            _warnWithoutAttribution(26, { fnName, preDestroyLink });
            return;
        }
        const module = gridApiFunctionsMap[fnName];
        if (gos.assertModuleRegistered(module, `\`api.${fnName}\``)) {
            beans.log.warn(27, { fnName, module });
        }
    }

    public override destroy(): void {
        super.destroy();
        this.fns = defaultFns;
        (this.beans as any) = null;
    }
}
