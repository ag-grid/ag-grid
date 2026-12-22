import type { FrameworkOverridesIncomingSource } from 'ag-stack';
import React, { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';

import type {
    ComponentType,
    Context,
    FrameworkComponentWrapper,
    GridApi,
    GridOptions,
    GridParams,
    Module,
    WrappableInterface,
} from 'ag-grid-community';
import {
    BaseComponentWrapper,
    GridCoreCreator,
    VanillaFrameworkOverrides,
    _combineAttributesAndGridOptions,
    _findEnterpriseCoreModule,
    _getGridOption,
    _processOnChange,
} from 'ag-grid-community';

import GroupCellRenderer from '../reactUi/cellRenderer/groupCellRenderer';
import { CellRendererComponentWrapper } from '../shared/customComp/cellRendererComponentWrapper';
import { ColumnSelectionLabelRendererComponentWrapper } from '../shared/customComp/columnSelectionLabelRendererComponentWrapper';
import { CustomOverlayComponentWrapper } from '../shared/customComp/customOverlayComponentWrapper';
import { DateComponentWrapper } from '../shared/customComp/dateComponentWrapper';
import { DragAndDropImageComponentWrapper } from '../shared/customComp/dragAndDropImageComponentWrapper';
import { FilterComponentWrapper } from '../shared/customComp/filterComponentWrapper';
import { FilterDisplayComponentWrapper } from '../shared/customComp/filterDisplayComponentWrapper';
import { FloatingFilterComponentWrapper } from '../shared/customComp/floatingFilterComponentWrapper';
import { FloatingFilterDisplayComponentWrapper } from '../shared/customComp/floatingFilterDisplayComponentWrapper';
import { InnerHeaderComponentWrapper } from '../shared/customComp/innerHeaderComponentWrapper';
import { MenuItemComponentWrapper } from '../shared/customComp/menuItemComponentWrapper';
import { StatusPanelComponentWrapper } from '../shared/customComp/statusPanelComponentWrapper';
import { ToolPanelComponentWrapper } from '../shared/customComp/toolPanelComponentWrapper';
import type { AgGridReactProps, InternalAgGridReactProps } from '../shared/interfaces';
import { PortalManager } from '../shared/portalManager';
import { ReactComponent } from '../shared/reactComponent';
import { LicenseContext, ModulesContext } from './agGridProvider';
import { RenderModeContext } from './beansContext';
import { createDetailCellRenderer } from './cellRenderer/detailCellRenderer';
import GridComp from './gridComp';
import { RenderStatusService } from './renderStatusService';
import { isReact19, runWithoutFlushSync } from './utils';

// Used to only pass gridOptions to the GridCoreCreator from the props
type ReactCompProps = Omit<InternalAgGridReactProps, keyof GridOptions>;
const reactPropsNotGridOptions: ReactCompProps = {
    gridOptions: undefined,
    modules: undefined,
    containerStyle: undefined,
    className: undefined,
    passGridApi: undefined,
    hasAncestorStyledRoot: undefined,
    componentWrappingElement: undefined,
};
// `children` is a React prop (a new element on every render), never a grid option
const excludeReactCompProps = new Set([...Object.keys(reactPropsNotGridOptions), 'children']);

export const AgGridReactUi = <TData,>(props: InternalAgGridReactProps<TData>) => {
    const modulesFromContext = useContext(ModulesContext);
    const licenseKeyFromContext = useContext(LicenseContext);
    const usesAgGridProvider = modulesFromContext !== null;

    const apiRef = useRef<GridApi<TData>>();
    const innermostRef = useRef<HTMLDivElement | null>(null);
    const portalManager = useRef<PortalManager | null>(null);
    const destroyFuncs = useRef<(() => void)[]>([]);
    const whenReadyFuncs = useRef<(() => void)[]>([]);
    const prevProps = useRef<AgGridReactProps<any>>(props);
    const frameworkOverridesRef = useRef<ReactFrameworkOverrides>();
    const gridIdRef = useRef<string | undefined>();

    const ready = useRef<boolean>(false);

    const [context, setContext] = useState<Context | undefined>(undefined);

    // Hook to enable Portals to be displayed via the PortalManager
    const [, setPortalRefresher] = useState(0);

    const setOutermostRef = useCallback((outermost: HTMLDivElement | null) => {
        if (!outermost) {
            ready.current = false;
            for (const f of destroyFuncs.current) {
                f();
            }
            destroyFuncs.current.length = 0;
            return;
        }

        const modules: Module[] = [...(props.modules ?? []), ...(modulesFromContext ?? [])];
        if (licenseKeyFromContext) {
            // find the EnterpriseCore module which implements _ModuleWithLicenseManager
            // if found, set the license key
            _findEnterpriseCoreModule(modules)?.setLicenseKey(licenseKeyFromContext);
        }

        if (!portalManager.current) {
            portalManager.current = new PortalManager(
                () => setPortalRefresher((prev) => prev + 1),
                props.componentWrappingElement
            );
            destroyFuncs.current.push(() => {
                portalManager.current?.destroy();
                portalManager.current = null;
            });
        }

        const mergedGridOps = _combineAttributesAndGridOptions(
            props.gridOptions,
            props,
            Object.keys(props).filter((key) => !excludeReactCompProps.has(key))
        );

        const processQueuedUpdates = () => {
            if (ready.current) {
                const getFn = () =>
                    frameworkOverridesRef.current?.shouldQueueUpdates() ? undefined : whenReadyFuncs.current.shift();
                let fn = getFn();
                while (fn) {
                    fn();
                    fn = getFn();
                }
            }
        };

        const frameworkOverrides = new ReactFrameworkOverrides(processQueuedUpdates, usesAgGridProvider);
        frameworkOverridesRef.current = frameworkOverrides;
        const renderStatus = new RenderStatusService();
        const gridParams: GridParams = {
            providedBeanInstances: {
                frameworkCompWrapper: new ReactFrameworkComponentWrapper(portalManager.current, mergedGridOps),
                renderStatus,
            },
            modules,
            frameworkOverrides,
            hasAncestorStyledRoot: props.hasAncestorStyledRoot,
        };

        const createUiCallback = (ctx: Context) => {
            setContext(ctx);
            ctx.createBean(renderStatus);

            destroyFuncs.current.push(() => {
                ctx.destroy();
            });

            // because React is Async, we need to wait for the UI to be initialised before exposing the API's
            ctx.getBean('ctrlsSvc').whenReady(
                {
                    addDestroyFunc: (func) => {
                        destroyFuncs.current.push(func);
                    },
                },
                () => {
                    if (ctx.isDestroyed()) {
                        return;
                    }

                    const api = apiRef.current;
                    if (api) {
                        props.passGridApi?.(api);
                    }
                }
            );
        };

        // this callback adds to ctrlsSvc.whenReady(), just like above, however because whenReady() executes
        // funcs in the order they were received, we know adding items here will be AFTER the grid has set columns
        // and data. this is because GridCoreCreator sets these between calling createUiCallback and acceptChangesCallback
        const acceptChangesCallback = (context: Context) => {
            context.getBean('ctrlsSvc').whenReady(
                {
                    addDestroyFunc: (func) => {
                        destroyFuncs.current.push(func);
                    },
                },
                () => {
                    for (const f of whenReadyFuncs.current) {
                        f();
                    }
                    whenReadyFuncs.current.length = 0;
                    ready.current = true;
                }
            );
        };

        const gridCoreCreator = new GridCoreCreator();
        // We ensure that the gridId is stable even in StrictMode
        mergedGridOps.gridId ??= gridIdRef.current;
        apiRef.current = gridCoreCreator.create(
            outermost,
            innermostRef.current!,
            mergedGridOps,
            createUiCallback,
            acceptChangesCallback,
            gridParams
        );
        destroyFuncs.current.push(() => {
            apiRef.current = undefined;
        });
        if (apiRef.current) {
            gridIdRef.current = apiRef.current.getGridId();
        }
    }, []);

    const style = useMemo(() => {
        return {
            width: '100%',
            height: '100%',
            ...props.containerStyle,
        };
    }, [props.containerStyle]);

    const processWhenReady = useCallback((func: () => void) => {
        if (ready.current && !frameworkOverridesRef.current?.shouldQueueUpdates()) {
            func();
        } else {
            whenReadyFuncs.current.push(func);
        }
    }, []);

    useEffect(() => {
        const changes = extractGridPropertyChanges(prevProps.current, props);
        prevProps.current = props;
        processWhenReady(() => {
            if (apiRef.current) {
                _processOnChange(changes, apiRef.current);
            }
        });
    }, [props]);

    const renderMode =
        !(React as any).useSyncExternalStore || _getGridOption(props, 'renderingMode') === 'legacy'
            ? 'legacy'
            : 'default';
    return (
        <div className={props.className} style={style} ref={setOutermostRef}>
            {/* IMPORTANT we need 3 layers of divs with NO className because the class is managed by the styled root */}
            <div /* do not set className here */>
                <div /* do not set className here */>
                    <div /* do not set className here */ ref={innermostRef}>
                        <RenderModeContext.Provider value={renderMode}>
                            {context && !context.isDestroyed() ? (
                                <GridComp key={context.instanceId} context={context} />
                            ) : null}
                            {portalManager.current?.getPortals() ?? null}
                        </RenderModeContext.Provider>
                    </div>
                </div>
            </div>
        </div>
    );
};

function extractGridPropertyChanges(prevProps: any, nextProps: any): { [p: string]: any } {
    const changes: { [p: string]: any } = {};
    for (const propKey of Object.keys(nextProps)) {
        if (excludeReactCompProps.has(propKey)) {
            continue;
        }
        const propValue = nextProps[propKey];
        if (prevProps[propKey] !== propValue) {
            changes[propKey] = propValue;
        }
    }
    for (const propKey of Object.keys(prevProps)) {
        if (!(propKey in nextProps) && !excludeReactCompProps.has(propKey)) {
            changes[propKey] = undefined;
        }
    }

    return changes;
}

class ReactFrameworkComponentWrapper
    extends BaseComponentWrapper<WrappableInterface>
    implements FrameworkComponentWrapper
{
    constructor(
        private readonly parent: PortalManager,
        private readonly gridOptions: GridOptions
    ) {
        super();
    }

    protected createWrapper(UserReactComponent: { new (): any }, componentType: ComponentType): WrappableInterface {
        const gridOptions = this.gridOptions;
        const getComponentClass = (propertyName: string) => {
            switch (propertyName) {
                case 'filter':
                    return _getGridOption(gridOptions, 'enableFilterHandlers')
                        ? FilterDisplayComponentWrapper
                        : FilterComponentWrapper;
                case 'floatingFilterComponent':
                    return _getGridOption(gridOptions, 'enableFilterHandlers')
                        ? FloatingFilterDisplayComponentWrapper
                        : FloatingFilterComponentWrapper;
                case 'dateComponent':
                    return DateComponentWrapper;
                case 'dragAndDropImageComponent':
                    return DragAndDropImageComponentWrapper;
                case 'loadingOverlayComponent':
                case 'noRowsOverlayComponent':
                case 'overlayComponent':
                case 'activeOverlay':
                    return CustomOverlayComponentWrapper;
                case 'statusPanel':
                    return StatusPanelComponentWrapper;
                case 'toolPanel':
                    return ToolPanelComponentWrapper;
                case 'menuItem':
                    return MenuItemComponentWrapper;
                case 'cellRenderer':
                case 'cellPrefixRenderer':
                    return CellRendererComponentWrapper;
                case 'columnLabelRenderer':
                    return ColumnSelectionLabelRendererComponentWrapper;
                case 'innerHeaderComponent':
                case 'innerHeaderGroupComponent':
                    return InnerHeaderComponentWrapper;
            }
        };
        const ComponentClass = getComponentClass(componentType.name);
        if (ComponentClass) {
            return new ComponentClass(UserReactComponent, this.parent, componentType);
        }
        // only renderers supporting JavaScript functions and tool panels should use fallback methods
        const suppressFallbackMethods = !componentType.supportsJsFunction && componentType.name !== 'toolPanel';
        return new ReactComponent(UserReactComponent, this.parent, componentType, suppressFallbackMethods);
    }
}

const DetailCellRenderer = createDetailCellRenderer(AgGridReactUi);

class ReactFrameworkOverrides extends VanillaFrameworkOverrides {
    private queueUpdates = false;
    public override readonly renderingEngine = 'react';

    constructor(
        private readonly processQueuedUpdates: () => void,
        public override readonly usesAgGridProvider: boolean
    ) {
        super('react');
    }

    private readonly frameworkComponents: any = {
        agGroupCellRenderer: GroupCellRenderer,
        agGroupRowRenderer: GroupCellRenderer,
        agDetailCellRenderer: DetailCellRenderer,
    };

    public override frameworkComponent(name: string): any {
        return this.frameworkComponents[name];
    }

    override isFrameworkComponent(comp: any): boolean {
        if (!comp) {
            return false;
        }
        const prototype = comp.prototype;
        const isJsComp = prototype && 'getGui' in prototype;
        return !isJsComp;
    }

    override wrapIncoming: <T>(callback: () => T, source?: FrameworkOverridesIncomingSource) => T = (
        callback,
        source
    ) => {
        if (source === 'ensureVisible') {
            // As ensureVisible could easily be called from an effect which is already running inside a React render
            // we need to run it without flushSync to avoid the DEV error from React when calling flushSync inside a render.
            // This does mean there will be a flicker as the grid redraws the cells in the new location but this is deemed
            // less of an issue then the error in the console for devs.
            return runWithoutFlushSync(callback);
        }
        return callback();
    };

    getLockOnRefresh(): void {
        this.queueUpdates = true;
    }

    releaseLockOnRefresh(): void {
        this.queueUpdates = false;
        this.processQueuedUpdates();
    }

    shouldQueueUpdates(): boolean {
        return this.queueUpdates;
    }

    runWhenReadyAsync(): boolean {
        // We make this async only for React 19 as StrictMode in React 19 double fires ref callbacks whereas previous versions of React do not.
        return isReact19();
    }
}
