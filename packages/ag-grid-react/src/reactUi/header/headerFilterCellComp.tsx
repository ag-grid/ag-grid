import { CssClassManager } from 'ag-stack';
import React, { memo, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';

import type {
    HeaderFilterCellCtrl,
    HeaderStyle,
    IFloatingFilter,
    IHeaderFilterCellComp,
    UserCompDetails,
} from 'ag-grid-community';
import { AgPromise, _EmptyBean } from 'ag-grid-community';

import { CustomContext } from '../../shared/customComp/customContext';
import { FloatingFilterComponentProxy } from '../../shared/customComp/floatingFilterComponentProxy';
import { FloatingFilterDisplayComponentProxy } from '../../shared/customComp/floatingFilterDisplayComponentProxy';
import type { CustomFloatingFilterCallbacks } from '../../shared/customComp/interfaces';
import { BeansContext } from '../beansContext';
import { showJsComp } from '../jsComp';
import { CssClasses } from '../utils';

const HeaderFilterCellComp = ({ ctrl }: { ctrl: HeaderFilterCellCtrl }) => {
    const { context, gos, tooltipSvc } = useContext(BeansContext);

    const [userStyles, setUserStyles] = useState<HeaderStyle>();

    const [cssBodyClasses, setBodyCssClasses] = useState<CssClasses>(() => new CssClasses());
    const [cssButtonWrapperClasses, setButtonWrapperCssClasses] = useState<CssClasses>(
        () => new CssClasses('ag-floating-filter-button', 'ag-hidden')
    );
    const [buttonWrapperAriaHidden, setButtonWrapperAriaHidden] = useState<'true' | 'false'>('false');
    const [userCompDetails, setUserCompDetails] = useState<UserCompDetails | null>();
    const [, setRenderKey] = useState<number>(1);

    const compBean = useRef<_EmptyBean>();
    const eGui = useRef<HTMLDivElement | null>(null);
    const eFloatingFilterBody = useRef<HTMLDivElement>(null);
    const eButtonWrapper = useRef<HTMLDivElement>(null);
    const eButtonShowMainFilter = useRef<HTMLButtonElement>(null);

    const cssManager = useRef<CssClassManager>();
    if (ctrl.isAlive() && !cssManager.current) {
        cssManager.current = new CssClassManager(() => eGui.current);
    }

    const userCompResolve = useRef<(value: IFloatingFilter) => void>();
    const userCompPromise = useRef<AgPromise<IFloatingFilter>>();

    const userCompRef = (value: IFloatingFilter) => {
        // We skip when it's un-setting
        if (value == null) {
            return;
        }

        userCompResolve.current?.(value);
    };

    const setRef = useCallback((eRef: HTMLDivElement | null) => {
        eGui.current = eRef;

        if (!eRef || !ctrl.isAlive() || context.isDestroyed()) {
            const mountedBean = compBean.current;
            compBean.current = context.destroyBean(mountedBean);
            ctrl.unsetComp(mountedBean); // after the bean, as the features on it read the comp as they are destroyed
            return;
        }
        compBean.current = context.createBean(new _EmptyBean());

        const compProxy: IHeaderFilterCellComp = {
            toggleCss: (name, on) => cssManager.current!.toggleCss(name, on),
            setUserStyles: (styles: HeaderStyle) => setUserStyles(styles),
            addOrRemoveBodyCssClass: (name, on) => setBodyCssClasses((prev) => prev.setClass(name, on)),
            setButtonWrapperDisplayed: (displayed) => {
                setButtonWrapperCssClasses((prev) => prev.setClass('ag-hidden', !displayed));
                setButtonWrapperAriaHidden(!displayed ? 'true' : 'false');
            },
            setWidth: (width) => {
                if (eGui.current) {
                    eGui.current.style.width = width;
                }
            },
            setCompDetails: (compDetails) => {
                // getFloatingFilterComp resolves to the comp these details build, not the one they replace
                userCompPromise.current = compDetails
                    ? new AgPromise<IFloatingFilter>((resolve) => {
                          userCompResolve.current = resolve;
                      })
                    : undefined;
                setUserCompDetails(compDetails);
            },
            getFloatingFilterComp: () => (userCompPromise.current ? userCompPromise.current : null),
            setMenuIcon: (eIcon) => eButtonShowMainFilter.current?.appendChild(eIcon),
        };

        ctrl.setComp(compProxy, eRef, eButtonShowMainFilter.current!, eFloatingFilterBody.current!, compBean.current);
        compBean.current.createOptionalManagedBean(tooltipSvc?.createTooltip(ctrl.getFilterButtonTooltip()));
    }, []);

    // js comps
    useLayoutEffect(
        () => showJsComp(userCompDetails, context, eFloatingFilterBody.current!, userCompRef),
        [userCompDetails]
    );

    const bodyClassName = useMemo(() => cssBodyClasses.toString(), [cssBodyClasses]);
    const buttonWrapperClassName = useMemo(() => cssButtonWrapperClasses.toString(), [cssButtonWrapperClasses]);

    const enableFilterHandlers = useMemo(() => gos.get('enableFilterHandlers'), []);
    const [floatingFilterCompProxy, setFloatingFilterCompProxy] = useState<
        FloatingFilterComponentProxy | FloatingFilterDisplayComponentProxy
    >();
    useEffect(() => {
        if (userCompDetails?.componentFromFramework) {
            const ProxyClass = enableFilterHandlers
                ? FloatingFilterDisplayComponentProxy
                : FloatingFilterComponentProxy;
            const compProxy = new ProxyClass(userCompDetails!.params, () => setRenderKey((prev) => prev + 1));
            userCompRef(compProxy as IFloatingFilter);
            setFloatingFilterCompProxy(compProxy);
        }
    }, [userCompDetails]);
    const floatingFilterProps = floatingFilterCompProxy?.getProps();

    const reactUserComp = userCompDetails?.componentFromFramework;
    const UserCompClass = userCompDetails?.componentClass;

    return (
        <div ref={setRef} style={userStyles} className="ag-header-cell ag-floating-filter" role="gridcell">
            <div ref={eFloatingFilterBody} className={bodyClassName} role="presentation">
                {reactUserComp && floatingFilterProps ? (
                    <CustomContext.Provider
                        value={{
                            setMethods: (methods: CustomFloatingFilterCallbacks) =>
                                floatingFilterCompProxy!.setMethods(methods),
                        }}
                    >
                        <UserCompClass {...floatingFilterProps} />
                    </CustomContext.Provider>
                ) : null}
            </div>
            <div
                ref={eButtonWrapper}
                aria-hidden={buttonWrapperAriaHidden}
                className={buttonWrapperClassName}
                role="presentation"
            >
                <button
                    ref={eButtonShowMainFilter}
                    type="button"
                    className="ag-button ag-floating-filter-button-button"
                    tabIndex={-1}
                ></button>
            </div>
        </div>
    );
};

export default memo(HeaderFilterCellComp);
