import type { AgElementParams, LocaleTextFunc } from 'ag-stack';
import { KeyCode, RefPlaceholder, _setAriaDisabled, _setAriaLabel, _setAriaRole, _translateTokens } from 'ag-stack';

import { AgInputNumberFieldSelector } from '../agWidgets/agInputNumberField';
import type { BeanCollection } from '../context/context';
import type { IRowModel } from '../interfaces/iRowModel';
import type { ControlTooltipHost } from '../tooltip/controlTooltipSource';
import type { BuiltInTooltipControl, TooltipLocation } from '../tooltip/tooltipComponent';
import { _createIconNoSpan } from '../utils/icon';
import type { AgComponentSelectorType } from '../widgets/component';
import { Component } from '../widgets/component';
import type { GridInputNumberField } from '../widgets/gridWidgetTypes';
import type { PaginationService } from './paginationService';
import {
    _formatPaginationNumber,
    _getPageAriaStatus,
    _getPageButtonTooltip,
    _renderPaginationPhrase,
    _splitPaginationTokens,
} from './paginationUtils';

export class PageSummaryComp extends Component implements ControlTooltipHost {
    private rowModel: IRowModel;
    private pagination: PaginationService;

    private readonly btFirst: HTMLElement = RefPlaceholder;
    private readonly btPrevious: HTMLElement = RefPlaceholder;
    private readonly btNext: HTMLElement = RefPlaceholder;
    private readonly btLast: HTMLElement = RefPlaceholder;
    private readonly lbCurrentInput: GridInputNumberField = RefPlaceholder;
    private readonly lbCurrentStatic: HTMLElement = RefPlaceholder;
    private readonly lbTotal: HTMLElement = RefPlaceholder;
    private readonly eDescription: HTMLElement = RefPlaceholder;

    private previousAndFirstButtonsDisabled = false;
    private nextButtonDisabled = false;
    private lastButtonDisabled = false;

    public ariaStatus = '';
    private readonly idPrefix: string;
    private readonly suppressPageInput: boolean;

    constructor(idPrefix: string, suppressPageInput?: boolean) {
        super();
        this.idPrefix = idPrefix;
        this.suppressPageInput = suppressPageInput ?? false;
    }

    public wireBeans(beans: BeanCollection): void {
        this.rowModel = beans.rowModel;
        this.pagination = beans.pagination!;
    }

    public postConstruct(): void {
        const localeTextFunc = this.getLocaleTextFunc();
        this.setTemplate(
            buildPageSummaryTemplate(this.idPrefix, this.suppressPageInput, localeTextFunc),
            this.suppressPageInput ? [] : [AgInputNumberFieldSelector]
        );
        insertNavIcons(this.gos.get('enableRtl'), this.beans, this.btFirst, this.btPrevious, this.btNext, this.btLast);
        this.initNavButtons();
        if (!this.suppressPageInput) {
            this.initPageInput();
        }
        this.refresh();
    }

    public getTooltipLocation(): TooltipLocation {
        return 'pagination';
    }

    public getControlTooltip(control: BuiltInTooltipControl): string | undefined {
        return _getPageButtonTooltip(this.getLocaleTextFunc(), control);
    }

    private initNavButtons(): void {
        const { btFirst, btPrevious, btNext, btLast } = this;
        this.activateTabIndex([btFirst, btPrevious, btNext, btLast]);
        for (const { el, fn, control } of [
            {
                el: btFirst,
                fn: this.onBtFirst.bind(this),
                control: 'firstPage',
            },
            {
                el: btPrevious,
                fn: this.onBtPrevious.bind(this),
                control: 'previousPage',
            },
            {
                el: btNext,
                fn: this.onBtNext.bind(this),
                control: 'nextPage',
            },
            {
                el: btLast,
                fn: this.onBtLast.bind(this),
                control: 'lastPage',
            },
        ] as const) {
            this.beans.tooltipSourceSvc?.addControlTooltip(this, el, control);
            this.addManagedListeners(el, {
                click: fn,
                keydown: (e: KeyboardEvent) => {
                    if (e.key === KeyCode.ENTER || e.key === KeyCode.SPACE) {
                        e.preventDefault();
                        fn();
                    }
                },
            });
        }
    }

    private initPageInput(): void {
        const { lbCurrentInput, pagination } = this;
        const eInput = lbCurrentInput.getInputElement();
        _setAriaRole(eInput, 'spinbutton');
        this.addManagedListeners(eInput, {
            keydown: (e: KeyboardEvent) => {
                const { key } = e;
                if (key !== KeyCode.ENTER && key !== KeyCode.ESCAPE && key !== KeyCode.UP && key !== KeyCode.DOWN) {
                    return;
                }
                e.preventDefault();
                let targetPage: number | null = null;
                const current = pagination.getCurrentPage();
                const maxPage = pagination.getTotalPages();
                switch (key) {
                    case KeyCode.ENTER:
                        this.commitPageInput();
                        break;
                    case KeyCode.ESCAPE:
                        lbCurrentInput.setValue(String(this.getDisplayPageNumber()), true); // needs to happen before blur below
                        eInput.blur();
                        break;
                    case KeyCode.UP:
                        if (current + 2 <= maxPage) {
                            targetPage = current + 2;
                        }
                        break;
                    case KeyCode.DOWN:
                        if (current !== 0) {
                            targetPage = current;
                        }
                        break;
                }
                if (targetPage !== null) {
                    lbCurrentInput.setValue(String(targetPage), true);
                    this.commitPageInput();
                }
            },
            blur: () => this.commitPageInput(),
        });
    }

    private onBtFirst(): void {
        if (!this.previousAndFirstButtonsDisabled) {
            this.pagination.goToFirstPage();
        }
    }

    private onBtPrevious(): void {
        if (!this.previousAndFirstButtonsDisabled) {
            this.pagination.goToPreviousPage();
        }
    }

    private onBtNext(): void {
        if (!this.nextButtonDisabled) {
            this.pagination.goToNextPage();
        }
    }

    private onBtLast(): void {
        if (!this.lastButtonDisabled) {
            this.pagination.goToLastPage();
        }
    }

    private commitPageInput(): void {
        const { pagination, lbCurrentInput } = this;
        const rawValue = lbCurrentInput.getValue(true);
        if (!rawValue?.trim()) {
            lbCurrentInput.setValue(String(this.getDisplayPageNumber()), true);
            return;
        }
        const rawValueNum = Number(rawValue);
        const total = pagination.getTotalPages();
        const isValid =
            Number.isFinite(rawValueNum) && Number.isInteger(rawValueNum) && rawValueNum >= 1 && rawValueNum <= total;
        if (!isValid) {
            lbCurrentInput.setValue(String(this.getDisplayPageNumber()), true);
            return;
        }
        pagination.goToPage(rawValueNum - 1);
    }

    /**
     * The 1-based page number shown to the user. With no pages at all this is 0, so an empty grid reads
     * `Page 0 of 0` alongside its `0 to 0 of 0` row summary. While the last row index is still unknown
     * (data loading, or infinite scroll) it stays at 1, as page 1 is yet to arrive.
     */
    private getDisplayPageNumber(): number {
        const { rowModel, pagination } = this;
        if (pagination.getTotalPages() > 0) {
            return pagination.getCurrentPage() + 1;
        }
        return rowModel.isLastRowIndexKnown() ? 0 : 1;
    }

    public refresh(): void {
        this.enableOrDisableButtons();
        this.updateLabels();
    }

    private enableOrDisableButtons(): void {
        const currentPage = this.pagination.getCurrentPage();
        const maxRowFound = this.rowModel.isLastRowIndexKnown();
        const totalPages = this.pagination.getTotalPages();

        this.previousAndFirstButtonsDisabled = currentPage === 0;
        this.toggleButtonDisabled(this.btFirst, this.previousAndFirstButtonsDisabled);
        this.toggleButtonDisabled(this.btPrevious, this.previousAndFirstButtonsDisabled);

        const zeroPagesToDisplay = maxRowFound && totalPages === 0;
        const onLastPage = currentPage === totalPages - 1;

        this.nextButtonDisabled = onLastPage || zeroPagesToDisplay;
        this.lastButtonDisabled = !maxRowFound || zeroPagesToDisplay || onLastPage;

        this.toggleButtonDisabled(this.btNext, this.nextButtonDisabled);
        this.toggleButtonDisabled(this.btLast, this.lastButtonDisabled);
    }

    private toggleButtonDisabled(button: HTMLElement, disabled: boolean): void {
        _setAriaDisabled(button, disabled);
        button.classList.toggle('ag-disabled', disabled);
    }

    private updateLabels(): void {
        const { rowModel, pagination, lbCurrentInput, lbCurrentStatic, lbTotal } = this;
        const lastPageFound = rowModel.isLastRowIndexKnown();
        const totalPages = pagination.getTotalPages();
        const localeTextFunc = this.getLocaleTextFunc();

        let lbTotalStr: string;
        if (lastPageFound) {
            lbTotalStr = this.formatNumber(totalPages);
        } else {
            lbTotalStr = localeTextFunc('more', 'more');
        }
        lbTotal.textContent = lbTotalStr;

        const lbCurrentValue = this.getDisplayPageNumber();
        const lbCurrent = this.formatNumber(lbCurrentValue);
        this.renderDescription(localeTextFunc, lastPageFound, lbCurrent, lbTotalStr);
        if (this.suppressPageInput) {
            lbCurrentStatic.textContent = lbCurrent;
        } else {
            // With no pages the only page number the input can hold is 0; while data loads it is 1
            const maxPage = Math.max(lbCurrentValue, totalPages);
            lbCurrentInput.setMin(Math.min(1, lbCurrentValue));
            lbCurrentInput.setMax(maxPage);
            // log10 returns number of digits (as an integer part + fraction) - 1,
            // bump that to 1 + 1x2 each side pad + 0.5 for borders and css oddities
            lbCurrentInput.getInputElement().style.width = `${Math.floor(Math.log10(Math.max(1, maxPage))) + 3.5}ch`;
            lbCurrentInput.setValue(lbCurrentValue.toString());
            const eInput = lbCurrentInput.getInputElement();
            _setAriaLabel(
                eInput,
                this.getPageInputLabel(localeTextFunc, String(lbCurrentValue), lastPageFound ? lbTotalStr : null)
            );
            eInput.setAttribute('aria-valuenow', String(lbCurrentValue));
            eInput.setAttribute('aria-valuemin', String(Math.min(1, lbCurrentValue)));
            eInput.setAttribute('aria-valuemax', String(maxPage));
        }

        this.ariaStatus = _getPageAriaStatus(localeTextFunc, lbCurrent, lastPageFound ? lbTotalStr : null);
    }

    /**
     * Places the page number and total where the phrase puts them. The phrase is read without values, so it stays the
     * same from page to page and the page input is not moved; a repeated token is filled with the current value.
     */
    private renderDescription(
        localeTextFunc: LocaleTextFunc,
        lastPageFound: boolean,
        page: string,
        total: string
    ): void {
        const pageWord = localeTextFunc('page', 'Page');
        // Built from the existing words so a localeText without these keys reads as before.
        const template = localeTextFunc(
            lastPageFound ? 'paginationPageSummary' : 'paginationPageSummaryUnknownTotal',
            `${pageWord} \${page} ${localeTextFunc('of', 'of')} \${total}`
        );
        const { suppressPageInput, lbCurrentStatic, lbCurrentInput, lbTotal } = this;
        const ePage = suppressPageInput ? lbCurrentStatic : lbCurrentInput.getGui();
        _renderPaginationPhrase(
            this.eDescription,
            _splitPaginationTokens(template),
            { page: ePage, total: lbTotal },
            { page, total }
        );
    }

    private getPageInputLabel(localeTextFunc: LocaleTextFunc, page: string, total: string | null): string {
        const prefix = `${localeTextFunc('page', 'Page')} ${localeTextFunc('number', 'number')},`;
        if (total == null) {
            return _translateTokens(localeTextFunc, 'ariaPaginationPageInputLabelUnknownTotal', `${prefix} \${page}`, {
                page,
            });
        }
        return _translateTokens(
            localeTextFunc,
            'ariaPaginationPageInputLabel',
            `${prefix} \${page} ${localeTextFunc('of', 'of')} \${total}`,
            { page, total }
        );
    }

    private formatNumber(value: number): string {
        return _formatPaginationNumber(value, this.gos, this.getLocaleTextFunc.bind(this));
    }

    public override destroy(): void {
        const tooltipSourceSvc = this.beans.tooltipSourceSvc;
        tooltipSourceSvc?.removeTooltip(this.btFirst);
        tooltipSourceSvc?.removeTooltip(this.btPrevious);
        tooltipSourceSvc?.removeTooltip(this.btNext);
        tooltipSourceSvc?.removeTooltip(this.btLast);
        super.destroy();
    }
}

function buildPageSummaryTemplate(
    idPrefix: string,
    noInput: boolean,
    localeTextFunc: LocaleTextFunc
): AgElementParams<AgComponentSelectorType> {
    const pageNumberChild = {
        cls: 'ag-paging-number',
        attrs: { id: `${idPrefix}-start-page-number` },
        tag: noInput ? 'span' : 'ag-input-number-field',
        ref: noInput ? 'lbCurrentStatic' : 'lbCurrentInput',
    } as const;

    return {
        tag: 'span',
        cls: 'ag-paging-page-summary-panel',
        role: 'presentation',
        children: [
            {
                tag: 'div',
                ref: 'btFirst',
                cls: 'ag-button ag-paging-button',
                role: 'button',
                attrs: { 'aria-label': localeTextFunc('firstPage', 'Go to first page') },
            },
            {
                tag: 'div',
                ref: 'btPrevious',
                cls: 'ag-button ag-paging-button',
                role: 'button',
                attrs: { 'aria-label': localeTextFunc('previousPage', 'Go to previous page') },
            },
            {
                tag: 'span',
                ref: 'eDescription',
                cls: 'ag-paging-description',
                children: [
                    pageNumberChild,
                    {
                        tag: 'span',
                        ref: 'lbTotal',
                        cls: 'ag-paging-number',
                        attrs: { id: `${idPrefix}-of-page-number` },
                    },
                ],
            },
            {
                tag: 'div',
                ref: 'btNext',
                cls: 'ag-button ag-paging-button',
                role: 'button',
                attrs: { 'aria-label': localeTextFunc('nextPage', 'Go to next page') },
            },
            {
                tag: 'div',
                ref: 'btLast',
                cls: 'ag-button ag-paging-button',
                role: 'button',
                attrs: { 'aria-label': localeTextFunc('lastPage', 'Go to last page') },
            },
        ],
    };
}

function insertNavIcons(
    isRtl: boolean,
    beans: BeanCollection,
    btFirst: HTMLElement,
    btPrevious: HTMLElement,
    btNext: HTMLElement,
    btLast: HTMLElement
): void {
    btFirst.insertAdjacentElement('afterbegin', _createIconNoSpan(isRtl ? 'last' : 'first', beans)!);
    btPrevious.insertAdjacentElement('afterbegin', _createIconNoSpan(isRtl ? 'next' : 'previous', beans)!);
    btNext.insertAdjacentElement('afterbegin', _createIconNoSpan(isRtl ? 'previous' : 'next', beans)!);
    btLast.insertAdjacentElement('afterbegin', _createIconNoSpan(isRtl ? 'first' : 'last', beans)!);
}
