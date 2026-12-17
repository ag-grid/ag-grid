import type {
    AgPropertyChangeSet,
    AgPropertyChangedEvent,
    AgPropertyChangedSource,
    AgPropertyValueChangedEvent,
    AgPropertyValueChangedListener,
    ICommonSource,
    IPropertiesService,
} from 'ag-stack';
import { LocalEventService, _exists, _throwErrors } from 'ag-stack';

import type { GridApi } from './api/gridApi';
import type { NamedBean } from './context/bean';
import { BeanStub } from './context/beanStub';
import type { BeanCollection } from './context/context';
import type { ColDef, ColGroupDef } from './entities/colDef';
import type { GridOptions } from './entities/gridOptions';
import type { AgEventType, AgPublicEventType } from './eventTypes';
import { ALWAYS_SYNC_GLOBAL_EVENTS, _PUBLIC_EVENTS } from './eventTypes';
import type { ColumnEventType } from './events';
import { GlobalGridOptions } from './globalGridOptions';
import type { GridOptionOrDefault, GridOptionsWithDefaults } from './gridOptionsDefault';
import { GRID_OPTION_DEFAULTS } from './gridOptionsDefault';
import type { AgGridCommon, WithoutGridCommon } from './interfaces/iCommon';
import type { ModuleName, ValidationModuleName } from './interfaces/iModule';
import type { RowModelType } from './interfaces/iRowModel';
import { _areModulesGridScoped, _isModuleRegistered, _isUmd } from './modules/moduleRegistry';
import type { AnyGridOptions } from './propertyKeys';
import { _PUBLIC_EVENT_HANDLERS_MAP } from './publicEventHandlersMap';
import { _logIfDebug } from './utils/log';
import { _isProtoPollutionKey } from './utils/mergeDeep';
import type { MissingModuleErrors } from './validation/errorMessages/errorText';
import { _reportMissingModule } from './validation/logging';
import { COLUMN_DEFINITION_MOD_VALIDATIONS } from './validation/rules/colDefValidations';
import { GRID_OPTIONS_MODULES } from './validation/rules/gridOptionsValidations';
import type { ValidationService } from './validation/validationService';
import type { ModuleValidation } from './validation/validationTypes';

type GetKeys<T, U> = {
    [K in keyof T]: T[K] extends U | undefined ? K : never;
}[keyof T];

/**
 * Get all the GridOption properties that strictly contain the provided type.
 * Does not include `any` properties.
 */
type KeysOfType<U> = Exclude<GetKeys<GridOptions, U>, AnyGridOptions>;

type NoArgFuncs = KeysOfType<() => any>;
type AnyArgFuncs = KeysOfType<(arg: 'NO_MATCH') => any>;
type CallbackProps = Exclude<KeysOfType<(params: AgGridCommon<any, any>) => any>, NoArgFuncs | AnyArgFuncs>;

export type ExtractParamsFromCallback<TCallback> = TCallback extends (params: infer PA) => any ? PA : never;
export type ExtractReturnTypeFromCallback<TCallback> = TCallback extends (params: AgGridCommon<any, any>) => infer RT
    ? RT
    : never;
type WrappedCallback<K extends CallbackProps, OriginalCallback extends GridOptions[K]> =
    | undefined
    | ((
          params: WithoutGridCommon<ExtractParamsFromCallback<OriginalCallback>>
      ) => ExtractReturnTypeFromCallback<OriginalCallback>);

export type PropertyChangedEvent = AgPropertyChangedEvent<GridOptionsWithDefaults>;
export type PropertyValueChangedEvent<K extends keyof GridOptions> = AgPropertyValueChangedEvent<
    GridOptionsWithDefaults,
    K
>;
type PropertyValueChangedListener<K extends keyof GridOptions> = AgPropertyValueChangedListener<
    GridOptionsWithDefaults,
    K
>;

/** Who changed an option: the stack's own sources, or the column event type of a grid feature setting one. */
export type PropertyChangedSource = AgPropertyChangedSource | ColumnEventType;

let changeSetId = 0;

const ASYNC_PUBLIC_EVENTS: ReadonlySet<AgEventType> = new Set(
    _PUBLIC_EVENTS.filter((eventType) => !ALWAYS_SYNC_GLOBAL_EVENTS.has(eventType))
);

export class GridOptionsService
    extends BeanStub
    implements NamedBean, IPropertiesService<GridOptionsWithDefaults>, ICommonSource<AgGridCommon<any, any>>
{
    beanName = 'gos' as const;

    private gridOptions: GridOptions;
    private validation?: ValidationService;
    private api: GridApi;
    private gridId: string;
    /** `enableTimezoneConversion` as the grid was created with: it is initial-only, so a later update is ignored. */
    public timezoneConversion: boolean;

    public wireBeans(beans: BeanCollection): void {
        this.gridOptions = beans.gridOptions;
        this.timezoneConversion = !!beans.gridOptions.enableTimezoneConversion;
        this.validation = beans.validation;
        this.api = beans.gridApi;
        this.gridId = beans.context.getId();
    }
    private readonly domDataKey = '__AG_' + Math.random().toString();

    // Used to hold user events until the grid is ready
    // Required to support React 19 StrictMode. See IFrameworkOverrides.runWhenReadyAsync but also is likely a good idea that onGridReady is the first event fired.
    private gridReadyFired = false;
    private gridReadyStarted = false;
    private queueEvents: { eventName: AgPublicEventType; event: any }[] = [];

    // This is quicker then having code call gridOptionsService.get('context')
    private get gridOptionsContext() {
        return this.gridOptions['context'];
    }

    private readonly propEventSvc: LocalEventService<keyof GridOptions> = new LocalEventService();

    public postConstruct(): void {
        this.validateGridOptions(this.gridOptions);

        const eventSvc = this.eventSvc;
        const onGlobalEvent = this.onGlobalEvent.bind(this);
        eventSvc.addGlobalListener(onGlobalEvent, true, ASYNC_PUBLIC_EVENTS);
        eventSvc.addGlobalListener(onGlobalEvent, false, ALWAYS_SYNC_GLOBAL_EVENTS);

        // Ensure the propertyEventService has framework overrides set so that it can fire events outside of angular
        this.propEventSvc.setFrameworkOverrides(this.beans.frameworkOverrides);

        this.addManagedEventListeners({
            gridOptionsChanged: ({ options }) => {
                this.updateGridOptions({ options, force: true, source: 'optionsUpdated' });
            },
        });
    }

    public override destroy(): void {
        super.destroy();
        this.queueEvents = [];
    }

    /**
     * Get the raw value of the GridOptions property provided.
     * @param property
     */
    public get<K extends keyof GridOptions>(property: K): GridOptionOrDefault<K> {
        return (
            this.gridOptions[property] ??
            (GRID_OPTION_DEFAULTS[property as keyof typeof GRID_OPTION_DEFAULTS] as GridOptionOrDefault<K>)
        );
    }

    /**
     * Get the GridOption callback but wrapped so that the common params of api and context are automatically applied to the params.
     * @param property GridOption callback properties based on the fact that this property has a callback with params extending AgGridCommon
     */
    public getCallback<K extends CallbackProps>(property: K): WrappedCallback<K, GridOptions[K]> {
        return this.mergeGridCommonParams(this.gridOptions[property]);
    }

    /**
     * Returns `true` if a value has been specified for this GridOption.
     * @param property GridOption property
     */
    public exists(property: keyof GridOptions): boolean {
        return _exists(this.gridOptions[property]);
    }

    /**
     * Wrap the user callback and attach the api and context to the params object on the way through.
     * @param callback User provided callback
     * @returns Wrapped callback where the params object not require api and context
     */
    private mergeGridCommonParams<P extends AgGridCommon<any, any>, T>(
        callback: ((params: P) => T) | undefined
    ): ((params: WithoutGridCommon<P>) => T) | undefined {
        if (callback) {
            const wrapped = (callbackParams: WithoutGridCommon<P>): T => {
                return callback(this.addCommon(callbackParams));
            };
            return wrapped;
        }
        return callback;
    }

    public updateGridOptions({
        options,
        force,
        source = 'api',
    }: {
        options: Partial<GridOptions>;
        force?: boolean;
        source?: PropertyChangedSource;
    }): void {
        const changeSet: AgPropertyChangeSet<GridOptions> = { id: changeSetId++, properties: [] };
        // all events are fired after grid options has finished updating.
        const events: PropertyValueChangedEvent<keyof GridOptions>[] = [];
        const { gridOptions, validation } = this;

        for (const key of Object.keys(options) as (keyof GridOptions)[]) {
            if (_isProtoPollutionKey(key)) {
                this.warn(366, { key });
                continue;
            }
            // apply global grid options if they exist for this key
            // Will only apply if the merge strategy is 'deep' and both global and provided values are objects
            const value = GlobalGridOptions.applyGlobalGridOption(key, options[key]);

            validation?.warnOnInitialPropertyUpdate(source, key);

            const shouldForce = force || (typeof value === 'object' && source === 'api'); // force objects as they could have been mutated.

            const previousValue = gridOptions[key];
            if (shouldForce || previousValue !== value) {
                gridOptions[key] = value;
                const event: PropertyValueChangedEvent<keyof GridOptions> = {
                    type: key,
                    currentValue: value,
                    previousValue,
                    changeSet,
                    // ag-stack's event names only 'api' | 'optionsUpdated'; the grid's own sources pass as they are
                    source: source as AgPropertyChangedSource,
                };
                events.push(event);
            }
        }

        this.validateGridOptions(this.gridOptions);

        // changeSet should just include the properties that have changed.
        changeSet.properties = events.map((event) => event.type);

        // Every changed option is notified even when a listener throws, as every value is already set.
        const errors: unknown[] = [];
        if (events.length !== 0) {
            // before the property events, whose listeners read the columns and rows these options rebuild
            try {
                this.beans.syncSvc.applyOptions(changeSet.properties, source);
            } catch (e) {
                errors.push(e);
            }
        }
        for (const event of events) {
            _logIfDebug(this, `Updated property ${event.type} from`, event.previousValue, ` to `, event.currentValue);
            errors.push(...this.propEventSvc.dispatchEventCollectingErrors(event));
        }
        _throwErrors(errors);
    }

    public addPropertyEventListener<K extends keyof GridOptions>(
        key: K,
        listener: PropertyValueChangedListener<K>
    ): void {
        this.propEventSvc.addEventListener(key, listener);
    }

    public removePropertyEventListener<K extends keyof GridOptions>(
        key: K,
        listener: PropertyValueChangedListener<K>
    ): void {
        this.propEventSvc.removeEventListener(key, listener);
    }

    /** Calls the gridOptions `onXxx` handler of a public event, the only events it is registered for. */
    private onGlobalEvent(eventType: AgEventType, event?: any): void {
        // prevent events from being fired _after_ the grid has been destroyed
        if (!this.isAlive()) {
            return;
        }

        const eventName = eventType as AgPublicEventType;
        // Queueing a diagnostic would deliver it after `onGridReady`, and drop it if the grid never gets there; a grid
        // destroyed inside `onGridReady` would drop its preDestroyed the same way. One destroyed before gets neither.
        if (
            this.gridReadyFired ||
            eventName === 'issueRaised' ||
            (eventName === 'gridPreDestroyed' && this.gridReadyStarted)
        ) {
            this.callEventHandler(eventName, event);
        } else if (eventName === 'gridReady') {
            this.gridReadyStarted = true;
            this.callEventHandler(eventName, event);
            this.gridReadyFired = true;
            for (const q of this.queueEvents) {
                this.callEventHandler(q.eventName, q.event);
            }
            this.queueEvents = [];
        } else {
            this.queueEvents.push({ eventName, event });
        }
    }

    private callEventHandler(eventName: AgPublicEventType, event: any): void {
        const eventHandler = this.gridOptions[_PUBLIC_EVENT_HANDLERS_MAP[eventName]];
        if (typeof eventHandler === 'function') {
            this.beans.frameworkOverrides.wrapOutgoing(() => eventHandler(event));
        }
    }

    public getDomDataKey(): string {
        return this.domDataKey;
    }

    /** Prefer _addGridCommonParams from gridOptionsUtils for bundle size savings */
    public addCommon<T extends AgGridCommon<TData, TContext>, TData = any, TContext = any>(
        params: WithoutGridCommon<T>
    ): T {
        (params as T).api = this.api;
        (params as T).context = this.gridOptionsContext;
        return params as T;
    }

    /** `prefix` qualifies the error's option name (e.g. `colDef.`) so it is clear where the option lives. */
    private validateOptions<T extends object>(options: T, modValidations: ModuleValidation<T>, prefix = ''): void {
        for (const key of Object.keys(options)) {
            const value = options[key as keyof T];
            if (value == null || value === false) {
                // false implies feature is disabled, don't validate.
                continue;
            }

            let moduleToCheck: ModuleValidation<T>[keyof T] | null | undefined = modValidations[key as keyof T];
            if (typeof moduleToCheck === 'function') {
                moduleToCheck = moduleToCheck(options, this.gridOptions, this.beans);
            }
            if (moduleToCheck) {
                this.assertModuleRegistered(moduleToCheck, `\`${prefix}${key}\``);
            }
        }
    }

    private validateGridOptions(gridOptions: GridOptions): void {
        this.validateOptions(gridOptions, GRID_OPTIONS_MODULES);
        this.validation?.processGridOptions(gridOptions);
    }

    public validateColDef(colDef: ColDef | ColGroupDef, colId: string, skipInferenceCheck?: boolean): void {
        if (skipInferenceCheck || !this.beans.dataTypeSvc?.isColPendingInference(colId)) {
            this.validateOptions(colDef, COLUMN_DEFINITION_MOD_VALIDATIONS, 'colDef.');
            this.validation?.validateColDef(colDef);
        }
    }

    public assertModuleRegistered<
        TId extends keyof MissingModuleErrors,
        // eslint-disable-next-line @typescript-eslint/no-unused-vars
        TShowMessageAtCallLocation = MissingModuleErrors[TId],
    >(moduleName: ValidationModuleName | ValidationModuleName[], reasonOrId: string | TId): boolean {
        const registered = Array.isArray(moduleName)
            ? moduleName.some((modName) => this.isModuleRegistered(modName))
            : this.isModuleRegistered(moduleName);
        if (!registered) {
            _reportMissingModule({
                ...this.getModuleErrorParams(),
                moduleName,
                reasonOrId,
            });
        }
        return registered;
    }

    public getModuleErrorParams(): {
        gridScoped: boolean;
        gridId: string;
        rowModelType: RowModelType;
        isUmd: boolean;
        usesAgGridProvider: boolean;
    } {
        return {
            gridId: this.gridId,
            gridScoped: _areModulesGridScoped(),
            rowModelType: this.get('rowModelType'),
            isUmd: _isUmd(),
            usesAgGridProvider: this.beans.frameworkOverrides.usesAgGridProvider ?? false,
        };
    }

    public isModuleRegistered(moduleName: ModuleName): boolean {
        return _isModuleRegistered(moduleName, this.gridId, this.get('rowModelType'));
    }
}
