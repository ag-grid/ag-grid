import { _observeResize, _setAriaControls, _setAriaLabel, _translateTokens } from 'ag-stack';

import { Component, KeyCode, _stopPropagationForAgGrid } from 'ag-grid-community';

export class AgHorizontalResize extends Component {
    private startingWidth: number;
    private minWidth: number = 100;
    private maxWidth: number | undefined;
    /** The last resized or displaced width, restored when available space allows. */
    private preferredWidth: number | undefined;
    private panelDisplayed = false;
    private resizeContainer: HTMLElement | null = null;
    private stopObservingContainer?: () => void;
    public inverted: boolean;

    constructor(
        private readonly elementToResize: HTMLElement,
        private readonly finishAnimation: () => void
    ) {
        super({
            tag: 'div',
            cls: 'ag-tool-panel-horizontal-resize',
            role: 'separator',
            attrs: { 'aria-orientation': 'vertical', tabindex: '-1' },
        });
    }

    public postConstruct(): void {
        const eGui = this.getGui();
        _setAriaControls(eGui, this.elementToResize.id);
        const finishedWithResizeFunc = this.beans.horizontalResizeSvc!.addResizeBar({
            eResizeBar: eGui,
            dragStartPixels: 1,
            onResizeStart: this.onResizeStart.bind(this),
            onResizing: this.onResizing.bind(this),
            onResizeEnd: this.onResizeEnd.bind(this),
        });

        this.addDestroyFunc(finishedWithResizeFunc);
        this.addDestroyFunc(() => this.stopObservingContainer?.());
        this.addDestroyFunc(_observeResize(this.beans, this.elementToResize, () => this.refreshWidth()));
        this.addManagedEventListeners({
            gridSizeChanged: () => this.refreshWidth(),
            sideBarUpdated: () => this.refreshWidth(),
        });
        this.addManagedPropertyListener('tabIndex', () => this.refreshTabIndex());
        this.addGuiEventListener('keydown', this.onKeyDown.bind(this));
        this.inverted = this.gos.get('enableRtl');
    }

    public setDefinition(label: string, minWidth?: number, maxWidth?: number): void {
        _setAriaLabel(
            this.getGui(),
            _translateTokens(this.getLocaleTextFunc(), 'ariaLabelToolPanelResize', 'Resize ${panelName} panel', {
                panelName: label,
            })
        );
        this.minWidth = minWidth ?? 100;
        this.maxWidth = maxWidth;
        this.refreshWidth();
    }

    public onPanelDisplayedChanged(displayed: boolean): void {
        this.panelDisplayed = displayed;
        this.refreshTabIndex();
        this.refreshWidth();
    }

    private refreshTabIndex(): void {
        this.getGui().tabIndex = this.panelDisplayed ? this.gos.get('tabIndex') : -1;
    }

    public refreshWidth(): void {
        const element = this.elementToResize;
        if (!this.isAlive() || !this.panelDisplayed || !element.isConnected || element.closest('.ag-hidden')) {
            return;
        }
        const sideBar = element.closest<HTMLElement>('.ag-side-bar');
        const container = sideBar?.parentElement ?? element.closest<HTMLElement>('.ag-tool-panel-external');
        if (container !== this.resizeContainer) {
            this.stopObservingContainer?.();
            this.resizeContainer = container;
            this.stopObservingContainer = container ? this.observeContainer(container, sideBar) : undefined;
        }
        if (!container?.clientWidth) {
            return;
        }
        if (element.classList.contains('ag-tool-panel-animating')) {
            return;
        }

        const width = element.offsetWidth;
        const { min, max } = this.getWidthLimits();
        const targetWidth = Math.min(max, Math.max(min, this.preferredWidth ?? width));
        if (targetWidth !== width) {
            this.preferredWidth ??= width;
            const actualWidth = this.setWidth(targetWidth);
            this.dispatchResizeEvent(true, true, actualWidth);
        } else {
            this.refreshAria(width, min, max);
        }
    }

    private observeContainer(container: HTMLElement, sideBar: HTMLElement | null): () => void {
        const refresh = () => this.refreshWidth();
        const stopObservingContainer = _observeResize(this.beans, container, refresh);
        // The side bar buttons count against the available width, and can widen without resizing the
        // panel or the container (e.g. once a web font loads), so watch the side bar as well.
        const stopObservingSideBar = sideBar ? _observeResize(this.beans, sideBar, refresh) : undefined;
        return () => {
            stopObservingContainer();
            stopObservingSideBar?.();
        };
    }

    private getWidthLimits(): { min: number; max: number } {
        const element = this.elementToResize;
        const sideBar = element.closest<HTMLElement>('.ag-side-bar');
        const gridBody = sideBar?.parentElement;
        const externalParent = element.closest<HTMLElement>('.ag-tool-panel-external');
        let availableWidth = externalParent?.clientWidth ?? 0;
        if (sideBar && gridBody) {
            availableWidth = gridBody.clientWidth - (sideBar.offsetWidth - element.offsetWidth);
        }
        const max = Math.max(0, Math.floor(Math.min(this.maxWidth ?? Infinity, availableWidth)));
        return { min: Math.min(this.minWidth, max), max };
    }

    private refreshAria(width: number, min: number, max: number): void {
        const eGui = this.getGui();
        eGui.setAttribute('aria-valuenow', String(width));
        eGui.setAttribute('aria-valuemin', String(min));
        eGui.setAttribute('aria-valuemax', String(max));
        eGui.setAttribute(
            'aria-valuetext',
            _translateTokens(this.getLocaleTextFunc(), 'ariaValueToolPanelWidth', '${width} pixels', {
                width: String(width),
            })
        );
    }

    private setWidth(width: number): number {
        const { min, max } = this.getWidthLimits();
        const newWidth = Math.min(max, Math.max(min, Math.floor(width)));
        this.elementToResize.style.setProperty('--ag-horizontal-size', `${newWidth}px`);
        const actualWidth = this.elementToResize.offsetWidth;
        this.refreshAria(actualWidth, min, max);
        return actualWidth;
    }

    private dispatchResizeEvent(start: boolean, end: boolean, width: number): void {
        this.eventSvc.dispatchEvent({
            type: 'toolPanelSizeChanged',
            width,
            started: start,
            ended: end,
        });
    }

    private onKeyDown(event: KeyboardEvent): void {
        if (event.key !== KeyCode.LEFT && event.key !== KeyCode.RIGHT) {
            return;
        }
        event.preventDefault();
        _stopPropagationForAgGrid(event);
        this.finishAnimation();
        const direction = this.inverted ? 1 : -1;
        const delta = event.key === KeyCode.LEFT ? -10 : 10;
        const width = this.elementToResize.offsetWidth;
        const { min, max } = this.getWidthLimits();
        if (Math.min(max, Math.max(min, width + delta * direction)) === width) {
            return;
        }
        this.onResizeStart();
        this.onResizeEnd(delta);
    }

    private onResizeStart(): void {
        this.finishAnimation();
        this.startingWidth = this.elementToResize.offsetWidth;
        this.dispatchResizeEvent(true, false, this.startingWidth);
    }

    private onResizeEnd(delta: number): void {
        this.onResizing(delta, true);
    }

    private onResizing(delta: number, isEnd: boolean = false): void {
        const direction = this.inverted ? -1 : 1;
        const previousWidth = this.elementToResize.offsetWidth;
        const width = this.setWidth(this.startingWidth - delta * direction);
        if (width !== previousWidth) {
            this.preferredWidth = width;
        }
        this.dispatchResizeEvent(false, isEnd, width);
    }
}
