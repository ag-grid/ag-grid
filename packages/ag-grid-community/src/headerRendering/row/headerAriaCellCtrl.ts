import type { BeanCollection } from '../../context/context';
import type { AgColumn } from '../../entities/agColumn';
import { _isDomLayout } from '../../gridOptionsUtils';
import {
    getAnchoredPosition,
    getPrintLayoutOffset,
    isRightAnchored,
} from '../../rendering/features/horizontalPositionUtils';
import type { HeaderCellCtrlInstanceId } from '../cells/abstractCell/abstractHeaderCellCtrl';
import { _nextHeaderCellInstanceId } from '../cells/abstractCell/abstractHeaderCellCtrl';

/** @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export interface IHeaderAriaCellComp {
    setText(text: string): void;
    setColIndex(ariaColIndex: number): void;
    /** One of `left` and `right` is a length, the other empty. */
    setPosition(left: string, right: string): void;
}

/**
 * @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time.
 * A visually hidden group-row header above a column with no group cell of its own: browsers place ARIA cells by DOM
 * order, one column each, so a group row needs one cell per drawn column. Holds the group's name, or none.
 */
export class HeaderAriaCellCtrl {
    public readonly instanceId: HeaderCellCtrlInstanceId;
    /** Scratch for the React list diff, trusted only where the list diffed holds this at that index. */
    public diffIndex = 0;
    private comp: IHeaderAriaCellComp | null = null;
    private text = '';
    // what was last written to the comp, so a layout that leaves it costs no write
    private drawnColIndex = -1;
    private drawnLeft = '';
    private drawnRight = '';

    constructor(
        public readonly column: AgColumn,
        private readonly beans: BeanCollection
    ) {
        this.instanceId = _nextHeaderCellInstanceId(column);
    }

    public setComp(comp: IHeaderAriaCellComp | null): void {
        this.comp = comp;
        if (comp) {
            comp.setText(this.text);
            this.drawnColIndex = -1;
            this.drawnLeft = '';
            this.drawnRight = '';
            this.refresh();
        }
    }

    public setText(text: string): void {
        if (text !== this.text) {
            this.text = text;
            this.comp?.setText(text);
        }
    }

    /** Places the cell at its column, as a screen reader scrolls the cell it reads into view. */
    public refresh(): void {
        const { comp, column, beans } = this;
        if (!comp) {
            return;
        }
        const ariaColIndex = column.ariaColIndex;
        if (ariaColIndex !== this.drawnColIndex) {
            this.drawnColIndex = ariaColIndex;
            comp.setColIndex(ariaColIndex);
        }
        const { gos, visibleCols } = beans;
        const lane = column.pinnedLane;
        const width = column.getActualWidth();
        const isPrintLayout = _isDomLayout(gos, 'print');
        const isRtl = gos.get('enableRtl');
        const offset = isPrintLayout ? getPrintLayoutOffset(column.left, lane, width, isRtl, visibleCols) : column.left;
        if (offset != null) {
            const rightAnchored = isRightAnchored(lane, isRtl, isPrintLayout);
            const position = `${getAnchoredPosition(offset, width, rightAnchored, isRtl, visibleCols)}px`;
            const left = rightAnchored ? '' : position;
            const right = rightAnchored ? position : '';
            if (left !== this.drawnLeft || right !== this.drawnRight) {
                this.drawnLeft = left;
                this.drawnRight = right;
                comp.setPosition(left, right);
            }
        }
    }
}
