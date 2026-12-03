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
    private ariaOwns: string | undefined;
    private externalRows = false;
    private readonly rowDestroyFuncs: Partial<Record<Side, () => void>> = {};

    constructor(private readonly setupRow: (element: HTMLElement) => (() => void) | undefined) {}

    public getRow(side: Side): HTMLElement {
        return this.rows[side] ?? this.addRow(side, _createElement({ tag: 'div', role: 'presentation' }));
    }

    public setExternalRow(side: Side, row: HTMLElement | null): void {
        this.externalRows = true;
        this.rowDestroyFuncs[side]?.();
        delete this.rowDestroyFuncs[side];
        if (row) {
            this.addRow(side, row);
        } else {
            delete this.rows[side];
        }
    }

    private addRow(side: Side, row: HTMLElement): HTMLElement {
        this.rows[side] = row;
        row.id = `${this.id}-${side}`;
        this.copyRowState(row);
        this.pendingRows ??= [];
        this.pendingRows.push(row);
        if (this.initialised) {
            this.rowDestroyFuncs[side] = this.setupRow(row);
        }
        return row;
    }

    public getExistingRow(side: Side): HTMLElement | undefined {
        return this.rows[side];
    }

    public initialise(): void {
        this.initialised = true;
        for (const side of ['left', 'right'] as const) {
            const row = this.rows[side];
            if (row) {
                this.copyRowClasses(row);
                this.rowDestroyFuncs[side] = this.setupRow(row);
            }
        }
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
        this.ariaOwns = undefined;
        centre.classList.add('ag-grid-scrolling-cells-with-pinned');
        this.forEachRow((row) => this.copyRowState(row));
        this.pendingRows = undefined;
    }

    private copyRowState(row: HTMLElement): void {
        const element = this.element;
        if (!element) {
            return;
        }
        if (this.initialised) {
            this.copyRowClasses(row);
        }
        row.style.cssText = element.style.cssText;
        for (const name of ['row-index', 'row-id', 'row-business-key']) {
            const value = element.getAttribute(name);
            if (value != null) {
                row.setAttribute(name, value);
            }
        }
    }

    private copyRowClasses(row: HTMLElement): void {
        if (this.element) {
            row.className = `${this.element.className} ag-row-pinned-section`;
        }
    }

    public refresh(left: boolean, right: boolean): void {
        if (!this.rows.left && !this.rows.right && this.ariaOwns == null) {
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
            const owns = [left && this.rows.left?.id, this.centre?.id, right && this.rows.right?.id]
                .filter(Boolean)
                .join(' ');
            if (owns !== this.ariaOwns) {
                element.setAttribute('aria-owns', owns);
                this.ariaOwns = owns;
            }
        } else if (this.ariaOwns != null) {
            element.removeAttribute('aria-owns');
            this.ariaOwns = undefined;
        }
    }

    private placeRow(parent: HTMLElement, side: Side, visible: boolean): void {
        if (this.externalRows) {
            return;
        }
        const row = this.rows[side];
        if (!row) {
            return;
        }
        if (!visible) {
            row.remove();
            return;
        }
        const container = PinnedRowSections.getContainer(parent, side);
        if (row.parentElement !== container) {
            container.appendChild(row);
        }
    }

    public static getContainer(parent: HTMLElement, side: Side): HTMLElement {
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
        return container;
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
        // Initial classes are copied together after the source row has finished initialising.
        if (!this.initialised || !name) {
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

    public clearRowBindings(): void {
        for (const side of ['left', 'right'] as const) {
            this.rowDestroyFuncs[side]?.();
            delete this.rowDestroyFuncs[side];
        }
    }

    public detach(): void {
        this.initialised = false;
        this.clearRowBindings();
        if (!this.externalRows) {
            this.forEachRow((row) => row.remove());
        }
    }
}
