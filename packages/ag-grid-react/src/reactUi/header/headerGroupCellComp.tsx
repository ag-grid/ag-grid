import { CssClassManager } from 'ag-stack';
import React, { memo, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';

import type {
    HeaderGroupCellCtrl,
    HeaderStyle,
    IHeaderGroupCellComp,
    IHeaderGroupComp,
    UserCompDetails,
} from 'ag-grid-community';
import { _EmptyBean, _applyHeaderWrapperHidden, _applyHeaderWrapperMaxHeight } from 'ag-grid-community';

import { BeansContext } from '../beansContext';
import { showJsComp } from '../jsComp';
import { CssClasses, isComponentStateless } from '../utils';

const HeaderGroupCellComp = ({ ctrl }: { ctrl: HeaderGroupCellCtrl }) => {
    const { context } = useContext(BeansContext);

    const [userStyles, setUserStyles] = useState<HeaderStyle>();
    const [cssResizableClasses, setResizableCssClasses] = useState<CssClasses>(() => new CssClasses());
    const [resizableAriaHidden, setResizableAriaHidden] = useState<'true' | 'false'>('false');
    const [ariaExpanded, setAriaExpanded] = useState<'true' | 'false' | undefined>();
    const [userCompDetails, setUserCompDetails] = useState<UserCompDetails>();

    const compBean = useRef<_EmptyBean>();
    const eGui = useRef<HTMLDivElement | null>(null);
    const eResize = useRef<HTMLDivElement>(null);
    const eHeaderCompWrapper = useRef<HTMLDivElement>(null);
    const userCompRef = useRef<IHeaderGroupComp>();

    const cssManager = useRef<CssClassManager>();
    if (ctrl.isAlive() && !cssManager.current) {
        cssManager.current = new CssClassManager(() => eGui.current);
    }

    const setRef = useCallback((eRef: HTMLDivElement | null) => {
        eGui.current = eRef;
        if (!eRef || !ctrl.isAlive() || context.isDestroyed()) {
            const mountedBean = compBean.current;
            compBean.current = context.destroyBean(mountedBean);
            ctrl.unsetComp(mountedBean); // after the bean, as the features on it read the comp as they are destroyed
            return;
        }
        compBean.current = context.createBean(new _EmptyBean());

        const compProxy: IHeaderGroupCellComp = {
            setWidth: (width: string) => {
                if (eGui.current) {
                    eGui.current.style.width = width;
                }
            },
            toggleCss: (name: string, on: boolean) => cssManager.current!.toggleCss(name, on),
            setUserStyles: (styles: HeaderStyle) => setUserStyles(styles),
            setHeaderWrapperHidden: (hidden: boolean) => {
                if (eHeaderCompWrapper.current) {
                    _applyHeaderWrapperHidden(eHeaderCompWrapper.current, hidden);
                }
            },
            setHeaderWrapperMaxHeight: (value: number | null) => {
                if (eHeaderCompWrapper.current) {
                    _applyHeaderWrapperMaxHeight(eHeaderCompWrapper.current, value);
                }
            },
            setUserCompDetails: (compDetails: UserCompDetails) => setUserCompDetails(compDetails),
            setResizableDisplayed: (displayed: boolean) => {
                setResizableCssClasses((prev) => prev.setClass('ag-hidden', !displayed));
                setResizableAriaHidden(!displayed ? 'true' : 'false');
            },
            setAriaExpanded: (expanded: 'true' | 'false' | undefined) => setAriaExpanded(expanded),
            getUserCompInstance: () => userCompRef.current || undefined,
        };

        ctrl.setComp(compProxy, eRef, eResize.current!, eHeaderCompWrapper.current!, compBean.current);
    }, []);

    // js comps
    useLayoutEffect(
        () => showJsComp(userCompDetails, context, eHeaderCompWrapper.current!, userCompRef),
        [context, userCompDetails]
    );

    // add drag handling, must be done after component is added to the dom
    useEffect(() => {
        if (eGui.current) {
            ctrl.setDragSource(eGui.current);
        }
    }, [userCompDetails]);

    const userCompStateless = useMemo(() => {
        const res = userCompDetails?.componentFromFramework && isComponentStateless(userCompDetails.componentClass);
        return !!res;
    }, [userCompDetails]);

    const resizableClassName = useMemo(
        () => 'ag-header-cell-resize ' + cssResizableClasses.toString(),
        [cssResizableClasses]
    );

    const reactUserComp = userCompDetails?.componentFromFramework;
    const UserCompClass = userCompDetails?.componentClass;

    return (
        <div
            ref={setRef}
            style={userStyles}
            className="ag-header-group-cell"
            role="columnheader"
            aria-expanded={ariaExpanded}
        >
            <div ref={eHeaderCompWrapper} className="ag-header-cell-comp-wrapper" role="presentation">
                {reactUserComp ? (
                    userCompStateless ? (
                        <UserCompClass {...userCompDetails!.params} />
                    ) : (
                        <UserCompClass {...userCompDetails!.params} ref={userCompRef} />
                    )
                ) : null}
            </div>
            <div ref={eResize} aria-hidden={resizableAriaHidden} className={resizableClassName}></div>
        </div>
    );
};

export default memo(HeaderGroupCellComp);
