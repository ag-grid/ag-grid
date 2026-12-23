import { _toString } from 'ag-stack';
import React, {
    forwardRef,
    useCallback,
    useContext,
    useImperativeHandle,
    useLayoutEffect,
    useMemo,
    useRef,
    useState,
} from 'react';

import type {
    GroupCellRendererParams,
    ICellRenderer,
    IGroupCellRenderer,
    IGroupCellRendererCtrl,
    UserCompDetails,
} from 'ag-grid-community';

import { BeansContext } from '../beansContext';
import { showJsComp } from '../jsComp';
import { CssClasses, isComponentStateless } from '../utils';

const GroupCellRenderer = forwardRef<ICellRenderer, GroupCellRendererParams>((props, ref) => {
    const { registry, context } = useContext(BeansContext);

    const eGui = useRef<HTMLElement | null>(null);
    const eValueRef = useRef<HTMLElement>(null);
    const eCheckboxRef = useRef<HTMLElement>(null);
    const eExpandedRef = useRef<HTMLElement>(null);
    const eContractedRef = useRef<HTMLElement>(null);
    const ctrlRef = useRef<IGroupCellRendererCtrl>();
    const innerRendererRef = useRef<ICellRenderer>();

    const [innerCompDetails, setInnerCompDetails] = useState<UserCompDetails>();
    const [childCount, setChildCount] = useState<string>();
    const [value, setValue] = useState<any>();
    const [cssClasses, setCssClasses] = useState<CssClasses>(() => new CssClasses());
    const [expandedCssClasses, setExpandedCssClasses] = useState<CssClasses>(() => new CssClasses('ag-hidden'));
    const [expandedAriaHidden, setExpandedAriaHidden] = useState<boolean>(true);
    const [contractedCssClasses, setContractedCssClasses] = useState<CssClasses>(() => new CssClasses('ag-hidden'));
    const [contractedAriaHidden, setContractedAriaHidden] = useState<boolean>(true);
    const [checkboxCssClasses, setCheckboxCssClasses] = useState<CssClasses>(() => new CssClasses('ag-invisible'));
    const [checkboxAriaHidden, setCheckboxAriaHidden] = useState<boolean>(true);

    useImperativeHandle(ref, () => {
        return {
            // force new instance when grid tries to refresh
            refresh() {
                return false;
            },
            isTextTruncated() {
                return ctrlRef.current?.isTextTruncated?.(eValueRef.current, innerRendererRef.current);
            },
        };
    });

    useLayoutEffect(() => {
        return showJsComp(innerCompDetails, context, eValueRef.current!, innerRendererRef);
    }, [innerCompDetails]);

    const setRef = useCallback((eRef: HTMLDivElement | null) => {
        eGui.current = eRef;
        if (!eRef || context.isDestroyed()) {
            ctrlRef.current = context.destroyBean(ctrlRef.current);
            return;
        }
        const compProxy: IGroupCellRenderer = {
            setInnerRenderer: (details, valueToDisplay) => {
                setInnerCompDetails(details);
                setValue(valueToDisplay);
            },
            setChildCount: (count) => setChildCount(count),
            toggleCss: (name, on) => setCssClasses((prev) => prev.setClass(name, on)),
            setContractedDisplayed: (displayed) => {
                setContractedCssClasses((prev) => prev.setClass('ag-hidden', !displayed));
                setContractedAriaHidden(!displayed);
            },
            setExpandedDisplayed: (displayed) => {
                setExpandedCssClasses((prev) => prev.setClass('ag-hidden', !displayed));
                setExpandedAriaHidden(!displayed);
            },
            setCheckboxVisible: (visible) => {
                setCheckboxCssClasses((prev) => prev.setClass('ag-invisible', !visible));
                setCheckboxAriaHidden(!visible);
            },
            setCheckboxSpacing: (add) =>
                setCheckboxCssClasses((prev) => prev.setClass('ag-group-checkbox-spacing', add)),
        };

        const groupCellRendererCtrl = registry.createDynamicBean<IGroupCellRendererCtrl>('groupCellRendererCtrl', true);
        if (groupCellRendererCtrl) {
            ctrlRef.current = context.createBean(groupCellRendererCtrl);
            ctrlRef.current.init(
                compProxy,
                eRef,
                eCheckboxRef.current!,
                eExpandedRef.current!,
                eContractedRef.current!,
                GroupCellRenderer,
                props
            );
        }
    }, []);

    const className = useMemo(() => `ag-cell-wrapper ${cssClasses.toString()}`, [cssClasses]);
    const expandedClassName = useMemo(() => `ag-group-expanded ${expandedCssClasses.toString()}`, [expandedCssClasses]);
    const contractedClassName = useMemo(
        () => `ag-group-contracted ${contractedCssClasses.toString()}`,
        [contractedCssClasses]
    );
    const checkboxClassName = useMemo(() => `ag-group-checkbox ${checkboxCssClasses.toString()}`, [checkboxCssClasses]);

    let content: React.ReactNode = null;
    if (innerCompDetails?.componentFromFramework) {
        const { componentClass: InnerRenderer, params } = innerCompDetails;
        content = isComponentStateless(InnerRenderer) ? (
            <InnerRenderer {...params} />
        ) : (
            <InnerRenderer {...params} ref={innerRendererRef} />
        );
    } else if (!innerCompDetails && value != null) {
        content = _toString(value);
    }

    // if there is no ColDef, it means this is a Full Width Group, then we need to add `role="gridcell"`.
    return (
        <span
            className={className}
            ref={setRef}
            {...(!props.colDef ? { role: ctrlRef.current?.getCellAriaRole() } : {})}
        >
            <span className={expandedClassName} ref={eExpandedRef} aria-hidden={expandedAriaHidden}></span>
            <span className={contractedClassName} ref={eContractedRef} aria-hidden={contractedAriaHidden}></span>
            <span className={checkboxClassName} ref={eCheckboxRef} aria-hidden={checkboxAriaHidden}></span>
            <span className="ag-group-value" ref={eValueRef}>
                {content}
            </span>
            <span className="ag-group-child-count">{childCount}</span>
        </span>
    );
});

// we do not memo() here, as it would stop the forwardRef working
export default GroupCellRenderer;
