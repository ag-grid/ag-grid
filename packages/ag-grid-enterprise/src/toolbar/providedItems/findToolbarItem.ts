import { _addManagedElementListeners, _debounce, _getActiveDomElement, _setDisabled, _translateTokens } from 'ag-stack';

import type {
    AgColumn,
    BuiltInTooltipControl,
    ControlTooltipHost,
    FindChangedEvent,
    FindMatch,
    GridInputTextField,
    IInputToolbarItemParams,
    IToolbarItemComp,
    IToolbarItemParams,
    TooltipLocation,
} from 'ag-grid-community';
import { AgInputTextField, Component, _createElement, _getAbsoluteRowIndex } from 'ag-grid-community';

import { INPUT_DEBOUNCE_MS, createToolbarIconButton, createToolbarInput } from './toolbarItemUtils';

let findInputIdCounter = 0;

function createMatchCount(inputId: string): HTMLLabelElement {
    return _createElement<HTMLLabelElement>({
        tag: 'label',
        cls: 'ag-toolbar-find-match-count',
        attrs: { for: inputId },
    });
}

export class FindToolbarItem extends Component implements IToolbarItemComp, ControlTooltipHost {
    private eInputField!: GridInputTextField;
    private eInput!: HTMLInputElement;
    private eMatchCount!: HTMLLabelElement;
    private ePrevButton!: HTMLButtonElement;
    private eNextButton!: HTMLButtonElement;
    private lastAnnouncement = '';

    constructor() {
        super({ tag: 'div', cls: 'ag-toolbar-item ag-toolbar-input ag-toolbar-find' });
    }

    public init(params: IToolbarItemParams<any, any, IInputToolbarItemParams>): void {
        if (!this.gos.isModuleRegistered('Find')) {
            this.beans.log.error(302, {
                itemName: 'agFindToolbarItem',
                moduleName: 'Find',
                ...this.gos.getModuleErrorParams(),
            });
            this.setDisplayed(false);
            return;
        }

        const localeTextFunc = this.getLocaleTextFunc();
        const label = localeTextFunc('toolbarFind', 'Find');
        const eGui = this.getGui();
        let findSearchValueTimeout: ReturnType<typeof setTimeout> | undefined;
        const flushFindSearchValue = () =>
            this.gos.updateGridOptions({ options: { findSearchValue: this.eInput.value } });

        this.eInputField = this.createManagedBean<GridInputTextField>(
            new AgInputTextField({
                clearButton: true,
                autoComplete: params.toolbarItemParams?.browserAutoComplete,
                onValueClear: () => {
                    clearTimeout(findSearchValueTimeout);
                    flushFindSearchValue();
                },
            })
        );
        const { eIconWrapper, eInput } = createToolbarInput(this.beans, this.eInputField, {
            label,
            iconName: 'search',
            initialValue: this.gos.get('findSearchValue'),
        });
        const inputId = `ag-toolbar-find-input-${++findInputIdCounter}`;
        eInput.id = inputId;
        if (eIconWrapper) {
            eGui.appendChild(eIconWrapper);
        }
        this.eInput = eInput;
        eGui.appendChild(this.eInputField.getGui());

        this.eMatchCount = createMatchCount(inputId);
        eGui.appendChild(this.eMatchCount);

        this.ePrevButton = createToolbarIconButton(this.beans, {
            iconName: 'previous',
            label: localeTextFunc('toolbarFindPreviousMatch', 'Go to previous match'),
            cls: 'ag-toolbar-find-button',
            disabled: true,
        });
        eGui.appendChild(this.ePrevButton);

        this.eNextButton = createToolbarIconButton(this.beans, {
            iconName: 'next',
            label: localeTextFunc('toolbarFindNextMatch', 'Go to next match'),
            cls: 'ag-toolbar-find-button',
            disabled: true,
        });
        eGui.appendChild(this.eNextButton);

        const tooltipSourceSvc = this.beans.tooltipSourceSvc;
        tooltipSourceSvc?.addControlTooltip(this, this.ePrevButton, 'findPrevious');
        tooltipSourceSvc?.addControlTooltip(this, this.eNextButton, 'findNext');

        const updateFindSearchValueDebounced = _debounce(this, flushFindSearchValue, INPUT_DEBOUNCE_MS);

        _addManagedElementListeners(this, this.eInput, {
            input: () => (findSearchValueTimeout = updateFindSearchValueDebounced()),
            keydown: (e: KeyboardEvent) => {
                if (e.key === 'Enter') {
                    e.preventDefault();
                    // Flush pending debounced update so navigation uses the latest typed value.
                    flushFindSearchValue();
                    this.navigate(e.shiftKey);
                }
            },
        });

        _addManagedElementListeners(this, this.ePrevButton, {
            click: () => this.navigate(true),
        });
        _addManagedElementListeners(this, this.eNextButton, {
            click: () => this.navigate(false),
        });

        this.addManagedEventListeners({
            findChanged: (event: FindChangedEvent) => this.onFindChanged(event),
        });

        this.addManagedPropertyListener('findSearchValue', ({ currentValue }) => {
            clearTimeout(findSearchValueTimeout);
            this.eInputField.setValue(currentValue ?? '', true);
        });

        this.syncMatchState();
    }

    public refresh(params: IToolbarItemParams<any, any, IInputToolbarItemParams>): boolean {
        if (!this.eInput) {
            return false;
        }
        this.eInputField.setAutoComplete(params.toolbarItemParams?.browserAutoComplete);
        this.eInputField.setValue(this.gos.get('findSearchValue'), true);
        this.syncMatchState();
        return true;
    }

    public override destroy(): void {
        const { ariaAnnounce, tooltipSourceSvc } = this.beans;
        ariaAnnounce?.cancelAnnouncement('find');
        // The buttons are unset when init stopped at its module check.
        tooltipSourceSvc?.removeTooltip(this.ePrevButton);
        tooltipSourceSvc?.removeTooltip(this.eNextButton);
        super.destroy();
    }

    private navigate(backwards: boolean): void {
        const findSvc = this.beans.findSvc;
        if (!findSvc) {
            return;
        }
        // Re-announce even when navigation wraps back onto the same match.
        this.lastAnnouncement = '';
        if (backwards) {
            findSvc.previous();
        } else {
            findSvc.next();
        }
    }

    private onFindChanged(event: FindChangedEvent): void {
        const { findSearchValue, activeMatch, totalMatches } = event;
        this.updateMatchDisplay(findSearchValue, activeMatch?.numOverall ?? 0, totalMatches);
        // A count without a current match is only spoken to the user typing in the Find box, not on load.
        const announce = !!activeMatch || _getActiveDomElement(this.beans) === this.eInput;
        this.updateAnnouncement(this.getAnnouncement(findSearchValue, activeMatch, totalMatches), announce);
    }

    private syncMatchState(): void {
        const findSvc = this.beans.findSvc;
        const findSearchValue = this.gos.get('findSearchValue');
        const activeMatch = findSvc?.activeMatch;
        const totalMatches = findSvc?.totalMatches ?? 0;
        this.updateMatchDisplay(findSearchValue, activeMatch?.numOverall ?? 0, totalMatches);
        this.updateAnnouncement(this.getAnnouncement(findSearchValue, activeMatch, totalMatches), false);
    }

    public getTooltipLocation(): TooltipLocation {
        return 'toolbar';
    }

    public getControlTooltip(control: BuiltInTooltipControl): string {
        const translate = this.getLocaleTextFunc();
        return control === 'findPrevious'
            ? translate('tooltipFindPreviousMatch', 'Go to previous match')
            : translate('tooltipFindNextMatch', 'Go to next match');
    }

    private updateMatchDisplay(findSearchValue: string | undefined, activeIndex: number, totalMatches: number): void {
        const hasSearch = !!findSearchValue?.length;

        this.eMatchCount.textContent = hasSearch ? `${activeIndex}/${totalMatches}` : '';

        const hasMatches = totalMatches > 0;
        if (this.ePrevButton.disabled === !hasMatches) {
            return;
        }

        _setDisabled(this.ePrevButton, !hasMatches);
        _setDisabled(this.eNextButton, !hasMatches);
        const tooltipSourceSvc = this.beans.tooltipSourceSvc;
        tooltipSourceSvc?.refreshControlTooltip(this.ePrevButton);
        tooltipSourceSvc?.refreshControlTooltip(this.eNextButton);
    }

    private updateAnnouncement(announcement: string, announce: boolean): void {
        const ariaAnnounce = this.beans.ariaAnnounce;
        if (!announcement || !announce) {
            ariaAnnounce?.cancelAnnouncement('find');
        } else if (announcement !== this.lastAnnouncement) {
            ariaAnnounce?.announceValue(announcement, 'find');
        }
        this.lastAnnouncement = announcement;
    }

    private getAnnouncement(
        findSearchValue: string | undefined,
        activeMatch: FindMatch | undefined,
        totalMatches: number
    ): string {
        if (!findSearchValue?.length) {
            return '';
        }
        const rowIndex = activeMatch?.node.rowIndex;
        if (!activeMatch || rowIndex == null) {
            return this.getMatchTotalAnnouncement(activeMatch?.numOverall ?? 0, totalMatches);
        }
        const { beans } = this;
        const row = _getAbsoluteRowIndex(beans, { rowIndex, rowPinned: activeMatch.node.rowPinned ?? null }) + 1;
        const { numOverall, column } = activeMatch;
        const columnName = column ? beans.colNames.getDisplayNameForColumn(column as AgColumn, 'header') : null;
        const localeTextFunc = this.getLocaleTextFunc();
        if (!columnName) {
            return _translateTokens(
                localeTextFunc,
                'ariaFindActiveMatchRow',
                'Match ${match} of ${total}, row ${row}',
                {
                    match: String(numOverall),
                    total: String(totalMatches),
                    row: String(row),
                }
            );
        }
        return _translateTokens(
            localeTextFunc,
            'ariaFindActiveMatch',
            'Match ${match} of ${total}, ${column}, row ${row}',
            { match: String(numOverall), total: String(totalMatches), column: columnName, row: String(row) }
        );
    }

    private getMatchTotalAnnouncement(matchIndex: number, totalMatches: number): string {
        const { gos } = this;
        const localeTextFunc = this.getLocaleTextFunc();
        // An app's own locale that predates these keys falls back to the language-neutral counter, not English.
        const hasAppLocale = gos.get('localeText') != null || gos.getCallback('getLocaleText') != null;
        const counter = hasAppLocale ? `${matchIndex}/${totalMatches}` : null;
        if (totalMatches === 0) {
            return localeTextFunc('ariaFindNoMatches', counter ?? 'No matches');
        }
        const total = { total: String(totalMatches) };
        return totalMatches === 1
            ? _translateTokens(localeTextFunc, 'ariaFindSingleMatch', counter ?? '${total} match', total)
            : _translateTokens(localeTextFunc, 'ariaFindMatchCount', counter ?? '${total} matches', total);
    }
}
