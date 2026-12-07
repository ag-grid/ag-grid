import { _addOrRemoveAttribute, _setAriaRowIndex } from 'ag-stack';
import React, { memo, useCallback, useContext, useRef, useState } from 'react';

import type {
    HeaderCellCtrl,
    HeaderFilterCellCtrl,
    HeaderGroupCellCtrl,
    HeaderRowCell,
    HeaderRowCtrl,
    IHeaderRowComp,
    PinnedSectionWidthsCache,
} from 'ag-grid-community';
import {
    HeaderAriaCellCtrl,
    _EmptyBean,
    _isHeaderFocusSuppressed,
    _updatePinnedSectionWidths,
} from 'ag-grid-community';

import { BeansContext } from '../beansContext';
import { agFlushSync, getNextValueIfDifferent } from '../utils';
import HeaderAriaCellComp from './headerAriaCellComp';
import HeaderCellComp from './headerCellComp';
import HeaderFilterCellComp from './headerFilterCellComp';
import HeaderGroupCellComp from './headerGroupCellComp';

/** The cells `ctrls` holds from `start` to `end`; `prev` itself while they are its cells, in its order. */
const nextLane = (
    prev: HeaderRowCell[],
    ctrls: HeaderRowCell[],
    start: number,
    end: number,
    forceOrder: boolean
): HeaderRowCell[] => {
    const len = end - start;
    let i = 0;
    while (i < len && prev[i] === ctrls[start + i]) {
        ++i;
    }
    // rendered cells keep their DOM place, as moving one cancels its slide transition
    return i === len && len === prev.length
        ? prev
        : getNextValueIfDifferent(prev, ctrls.slice(start, end), forceOrder, true);
};

/** Whether `lane` holds the cells `ctrls` holds from `start` to `end`, in that order. */
const isLaneInOrder = (lane: HeaderRowCell[], ctrls: HeaderRowCell[], start: number, end: number): boolean => {
    if (lane.length !== end - start) {
        return false;
    }
    for (let i = 0, len = lane.length; i < len; ++i) {
        if (lane[i] !== ctrls[start + i]) {
            return false;
        }
    }
    return true;
};

const HeaderRowComp = ({
    ctrl,
    setRowGui,
}: {
    ctrl: HeaderRowCtrl;
    setRowGui: (instanceId: number, eGui: HTMLDivElement | null) => void;
}) => {
    const beans = useContext(BeansContext);
    const { context, visibleCols, gos } = beans;

    const eGui = useRef<HTMLDivElement | null>(null);
    const ePinnedLeft = useRef<HTMLDivElement | null>(null);
    const eScrolling = useRef<HTMLDivElement | null>(null);
    const ePinnedRight = useRef<HTMLDivElement | null>(null);
    const compBean = useRef<_EmptyBean>();

    // the cell ctrls rendered in each lane: left, centre, right
    const lanesRef = useRef<HeaderRowCell[][]>([[], [], []]);
    const [lanes, setLanes] = useState(lanesRef.current);
    /** The cells last set, in column order, while a slide delays putting the lanes in that order. */
    const unorderedRef = useRef<HeaderRowCell[][] | null>(null);
    const [tabIndex, setTabIndex] = useState<number | undefined>(() =>
        _isHeaderFocusSuppressed(beans) ? undefined : gos.get('tabIndex')
    );

    const pinnedWidthsCache = useRef<PinnedSectionWidthsCache>({
        pinnedLeftWidth: undefined,
        centerWidth: undefined,
        pinnedRightWidth: undefined,
    });

    const refreshPinnedWidths = useCallback(() => {
        if (!ePinnedLeft.current || !eScrolling.current || !ePinnedRight.current) {
            return;
        }
        const isPrint = gos.get('domLayout') === 'print';
        _updatePinnedSectionWidths(
            visibleCols,
            isPrint,
            { ePinnedLeft: ePinnedLeft.current, eScrolling: eScrolling.current, ePinnedRight: ePinnedRight.current },
            pinnedWidthsCache.current
        );
    }, [gos, visibleCols]);

    const setRef = useCallback(
        (eRef: HTMLDivElement | null) => {
            eGui.current = eRef;
            setRowGui(ctrl.instanceId, eRef);
            if (!eRef || !ctrl.isAlive() || context.isDestroyed()) {
                compBean.current = context.destroyBean(compBean.current);
                return;
            }

            compBean.current = context.createBean(new _EmptyBean());

            const compProxy: IHeaderRowComp = {
                setTop: (value) => {
                    if (eGui.current) {
                        eGui.current.style.top = value;
                    }
                },
                setHeight: (value) => {
                    if (eGui.current) {
                        eGui.current.style.height = value;
                    }
                },
                setHeaderCtrls: (ctrls, centreStart, rightStart, forceOrder, afterScroll) => {
                    const [prevLeft, prevCentre, prevRight] = lanesRef.current;
                    const left = nextLane(prevLeft, ctrls, 0, centreStart, forceOrder);
                    const centre = nextLane(prevCentre, ctrls, centreStart, rightStart, forceOrder);
                    const right = nextLane(prevRight, ctrls, rightStart, ctrls.length, forceOrder);
                    if (left !== prevLeft || centre !== prevCentre || right !== prevRight) {
                        const next = [left, centre, right];
                        lanesRef.current = next;
                        agFlushSync(afterScroll, () => setLanes(next));
                    }
                    const inOrder =
                        isLaneInOrder(left, ctrls, 0, centreStart) &&
                        isLaneInOrder(centre, ctrls, centreStart, rightStart) &&
                        isLaneInOrder(right, ctrls, rightStart, ctrls.length);
                    if (inOrder) {
                        unorderedRef.current = null;
                        return;
                    }
                    const queued = unorderedRef.current !== null;
                    unorderedRef.current = [
                        ctrls.slice(0, centreStart),
                        ctrls.slice(centreStart, rightStart),
                        ctrls.slice(rightStart),
                    ];
                    if (!queued) {
                        // rendered cells keep their place while columns move, so they slide; once the slide ends
                        // they go in column order, as screen readers pair header and body cells by place in the row
                        const order = () => {
                            const ordered = unorderedRef.current;
                            unorderedRef.current = null;
                            if (ordered && ctrl.isAlive()) {
                                lanesRef.current = ordered;
                                setLanes(ordered);
                            }
                        };
                        const colAnimation = beans.colAnimation;
                        if (colAnimation) {
                            colAnimation.executeLaterVMTurn(order); // at once when no slide is running
                        } else {
                            order();
                        }
                    }
                },
                refreshPinnedCellGroupWidths: () => refreshPinnedWidths(),
                setWidth: (value) => {
                    if (eGui.current) {
                        eGui.current.style.width = value;
                    }
                },
                setRowIndex: (rowIndex) => {
                    if (eGui.current) {
                        _setAriaRowIndex(eGui.current, rowIndex);
                        eGui.current.classList.toggle('ag-header-row-not-first', rowIndex !== 1);
                    }
                },
                setTabIndex,
                setAriaHidden: (hidden) => {
                    if (eGui.current) {
                        _addOrRemoveAttribute(eGui.current, 'aria-hidden', hidden ? 'true' : null);
                    }
                },
            };

            ctrl.setComp(compProxy, compBean.current);
        },
        [beans, context, ctrl, refreshPinnedWidths, setRowGui]
    );

    const createCellJsx = useCallback(
        (cellCtrl: HeaderRowCell) => {
            if (cellCtrl instanceof HeaderAriaCellCtrl) {
                return <HeaderAriaCellComp ctrl={cellCtrl} key={cellCtrl.instanceId} />;
            }
            switch (ctrl.type) {
                case 'group':
                    return <HeaderGroupCellComp ctrl={cellCtrl as HeaderGroupCellCtrl} key={cellCtrl.instanceId} />;
                case 'filter':
                    return <HeaderFilterCellComp ctrl={cellCtrl as HeaderFilterCellCtrl} key={cellCtrl.instanceId} />;
                default:
                    return <HeaderCellComp ctrl={cellCtrl as HeaderCellCtrl} key={cellCtrl.instanceId} />;
            }
        },
        [ctrl.type]
    );

    return (
        <div ref={setRef} className={ctrl.headerRowClass} role="row" tabIndex={tabIndex}>
            <div ref={ePinnedLeft} className="ag-grid-pinned-left-cells" role="presentation">
                <div className="ag-grid-container-wrapper" role="presentation">
                    {lanes[0].map(createCellJsx)}
                </div>
            </div>
            <div ref={eScrolling} className="ag-grid-scrolling-cells" role="presentation">
                {lanes[1].map(createCellJsx)}
            </div>
            <div ref={ePinnedRight} className="ag-grid-pinned-right-cells" role="presentation">
                <div className="ag-grid-container-wrapper" role="presentation">
                    {lanes[2].map(createCellJsx)}
                </div>
            </div>
        </div>
    );
};

export default memo(HeaderRowComp);
