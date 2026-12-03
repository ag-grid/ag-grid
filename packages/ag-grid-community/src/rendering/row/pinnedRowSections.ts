import { _addStylesToElement } from 'ag-stack';

import type { RowStyle } from '../../entities/gridOptions';
import { _createElement } from '../../utils/element';

type Side = 'left' | 'right';
export type PinnedRowElements = Partial<Record<Side, HTMLElement>>;
const containers = new WeakMap<HTMLElement, PinnedRowElements>();
let nextId = 0;

/** @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export class PinnedRowSections {
    private readonly rows: PinnedRowElements = {};
    private readonly id = `ag-pinned-row-${nextId++}`;
    private element: HTMLElement | undefined;
    private centre: HTMLElement | undefined;
    private initialised = false;
    private pendingRows: HTMLElement[] | undefined;

    constructor(private readonly setupRow: (element: HTMLElement) => void) {}

    public getRow(side: Side): HTMLElement {
        let row = this.rows[side];
        if (!row) {
            row = this.rows[side] = _createElement({ tag: 'div', role: 'presentation' });
            row.id = `${this.id}-${side}`;
            this.copyRowState(row);
            this.pendingRows ??= [];
            this.pendingRows.push(row);
            if (this.initialised) {
                this.setupRow(row);
            }
        }
        return row;
    }

    public getExistingRow(side: Side): HTMLElement | undefined {
        return this.rows[side];
    }

    public initialise(): void {
        this.initialised = true;
        this.forEachRow(this.setupRow);
    }

    public setRowElement(element: HTMLElement, centre: HTMLElement): void {
        if (this.element === element && this.centre === centre) {
            // React can create a side while the source row still reflects the previous commit.
            if (this.pendingRows) {
                for (const row of this.pendingRows) {
                    this.copyRowState(row);
                }
                this.pendingRows = undefined;
            }
            return;
        }
        this.element = element;
        this.centre = centre;
        this.forEachRow((row) => this.copyRowState(row));
        this.pendingRows = undefined;
    }

    private copyRowState(row: HTMLElement): void {
        const element = this.element;
        if (!element) {
            return;
        }
        row.className = `${element.className} ag-row-pinned-section`;
        row.style.cssText = element.style.cssText;
        for (const name of ['row-index', 'row-id', 'row-business-key']) {
            const value = element.getAttribute(name);
            if (value != null) {
                row.setAttribute(name, value);
            }
        }
    }

    public refresh(left: boolean, right: boolean): void {
        if (!this.rows.left && !this.rows.right) {
            return;
        }
        const element = this.element;
        const parent = element?.parentElement;
        if (!element || !parent) {
            return;
        }
        this.placeRow(parent, 'left', left);
        this.placeRow(parent, 'right', right);
        if (left || right) {
            if (this.centre && !this.centre.id) {
                this.centre.id = `${this.id}-centre`;
            }
            // Include the DOM child too, so accessibility follows column order rather than ownership order.
            element.setAttribute(
                'aria-owns',
                [left && this.rows.left?.id, this.centre?.id, right && this.rows.right?.id].filter(Boolean).join(' ')
            );
        } else {
            element.removeAttribute('aria-owns');
        }
    }

    private placeRow(parent: HTMLElement, side: Side, visible: boolean): void {
        const row = this.rows[side];
        if (!row) {
            return;
        }
        if (!visible) {
            row.remove();
            return;
        }
        let pair = containers.get(parent);
        if (!pair) {
            pair = {};
            containers.set(parent, pair);
        }
        let container = pair[side];
        if (!container) {
            container = pair[side] = _createElement({
                tag: 'div',
                cls: `ag-pinned-${side}-rows`,
                role: 'presentation',
            });
            parent.appendChild(container);
        }
        if (row.parentElement !== container) {
            container.appendChild(row);
        }
    }

    public ensureDomOrder(previous: PinnedRowElements): void {
        for (const side of ['left', 'right'] as const) {
            const row = this.rows[side];
            const parent = row?.parentElement;
            if (!row || !parent) {
                continue;
            }
            const next = previous[side] ? previous[side].nextSibling : parent.firstChild;
            if (next !== row) {
                if (next) {
                    next.before(row);
                } else {
                    parent.appendChild(row);
                }
            }
            previous[side] = row;
        }
    }

    public toggleCss(name: string, on: boolean): void {
        if (!name) {
            return;
        }
        // Match CssClassManager without splitting the usual single-class updates.
        if (name.includes(' ')) {
            const names = name.split(' ');
            for (let i = 0, len = names.length; i < len; ++i) {
                this.toggleCss(names[i], on);
            }
            return;
        }
        this.forEachRow((row) => row.classList.toggle(name, on));
    }

    public setAttribute(name: string, value: string): void {
        this.forEachRow((row) => row.setAttribute(name, value));
    }

    public setStyle(name: string, value: string): void {
        this.forEachRow((row) => row.style.setProperty(name, value));
    }

    public setUserStyles(styles: RowStyle | undefined): void {
        this.forEachRow((row) => _addStylesToElement(row, styles));
    }

    public copyStylesFromRow(): void {
        if (!this.rows.left && !this.rows.right) {
            return;
        }
        const styles = this.element?.style.cssText;
        if (styles != null) {
            this.forEachRow((row) => {
                row.style.cssText = styles;
            });
        }
    }

    public forEachRow(callback: (row: HTMLElement) => void): void {
        const { left, right } = this.rows;
        if (left) {
            callback(left);
        }
        if (right) {
            callback(right);
        }
    }

    public contains(element: Element | null): boolean {
        return !!element && (!!this.rows.left?.contains(element) || !!this.rows.right?.contains(element));
    }

    public detach(): void {
        this.initialised = false;
        this.forEachRow((row) => row.remove());
    }
}
