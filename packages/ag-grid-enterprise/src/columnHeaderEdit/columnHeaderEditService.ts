import type {
    AgColumn,
    AgProvidedColumnGroup,
    ColumnHeaderEditOptions,
    IColumnHeaderEditService,
    IDeferredColumnStaging,
    MenuItemDef,
    NamedBean,
} from 'ag-grid-community';
import {
    BeanStub,
    _createIconNoSpan,
    _dispatchGroupHeaderNameChangedEvent,
    _setColGroupHeaderNameOverride,
    isProvidedColumnGroup,
} from 'ag-grid-community';

import { getGridColumnGroup, getProvidedGroupDisplayName } from '../columns/providedColumnGroupUtils';
import { ColumnHeaderEditPopup } from './columnHeaderEditPopup';

type EditTarget = AgColumn | AgProvidedColumnGroup;

export class ColumnHeaderEditService extends BeanStub implements NamedBean, IColumnHeaderEditService {
    beanName = 'colHeaderEditSvc' as const;

    private activePopup: ColumnHeaderEditPopup | null = null;
    private editingTarget: EditTarget | null = null;
    /** The name the open editor started from or last followed: a deferred commit of it changes nothing. */
    private editedName = '';
    /** Set while the open editor stages its name for a deferred Columns Tool Panel. */
    private staging: IDeferredColumnStaging | undefined;

    private getOptions(): ColumnHeaderEditOptions | undefined {
        const options = this.gos.get('columnHeaderEdit');
        return typeof options === 'object' && options != null ? options : undefined;
    }

    // 'live' by default, matching Calculated Columns.
    public isLiveApplyMode(): boolean {
        return this.getOptions()?.applyMode !== 'deferred';
    }

    private isHighlightSuppressed(): boolean {
        return this.getOptions()?.suppressColumnHighlighting === true;
    }

    public isHighlightedColumn(column: AgColumn): boolean {
        return this.editingTarget === column && !this.isHighlightSuppressed();
    }

    // by id: the columns tool panel edits its own copy of the group
    public isHighlightedGroup(columnGroup: AgProvidedColumnGroup): boolean {
        const target = this.editingTarget;
        return isProvidedColumnGroup(target) && target.groupId === columnGroup.groupId && !this.isHighlightSuppressed();
    }

    // Toggle the edited header's highlight without recreating the header component.
    private setEditingTarget(target: EditTarget | null): void {
        const previous = this.editingTarget;
        this.editingTarget = target;
        this.refreshHighlight(previous);
        if (target && target !== previous) {
            this.refreshHighlight(target);
        }
    }

    private refreshHighlight(target: EditTarget | null): void {
        if (!target) {
            return;
        }
        this.beans.ctrlsSvc.getHeaderRowContainerCtrl()?.onEditHighlightChanged(target);
    }

    public isEditable(target: EditTarget): boolean {
        if (isProvidedColumnGroup(target)) {
            return !!target.colGroupDef?.headerNameEditable;
        }
        // Calculated columns are renamed via their own modal, so the inline editor must not be a second
        // source of truth for the header name.
        return !!target.colDef.headerNameEditable && !target.calculated;
    }

    /** The name the target shows, staged until Apply when the editor stages it. */
    private getEditableHeaderName(target: EditTarget): string {
        const { beans, staging } = this;
        const name = isProvidedColumnGroup(target)
            ? getProvidedGroupDisplayName(beans, target, 'header', staging)
            : beans.colNames.getDisplayNameForColumn(target, 'header', false, staging);
        return name != null ? String(name) : '';
    }

    public applyHeaderName(target: EditTarget, headerName: string | null): void {
        if (isProvidedColumnGroup(target)) {
            const beans = this.beans;
            const syncSvc = beans.syncSvc;
            // one column update, its grid event raised inside, as a column's rename does
            syncSvc.beginUpdate();
            try {
                if (!_setColGroupHeaderNameOverride(beans, target.groupId, headerName)) {
                    return;
                }
                _dispatchGroupHeaderNameChangedEvent(
                    beans.eventSvc,
                    getGridColumnGroup(beans, target),
                    'uiColumnHeaderEdit'
                );
            } finally {
                syncSvc.endUpdate();
            }
        } else {
            target.setHeaderNameOverride(headerName, 'uiColumnHeaderEdit');
        }
    }

    public postConstruct(): void {
        // Editing can be launched from the column chooser context menu, so tie the popup's lifetime to it.
        this.addManagedEventListeners({
            columnMenuVisibleChanged: (event) => {
                if (!event.visible && event.key === 'columnChooser') {
                    this.destroyActivePopup();
                }
            },
        });
    }

    public getEditColumnNameMenuItem(target: EditTarget, staging?: IDeferredColumnStaging): MenuItemDef | null {
        if (!this.isEditable(target)) {
            return null;
        }
        return {
            name: this.getLocaleTextFunc()('editColumnName', 'Edit Column Name'),
            icon: _createIconNoSpan('columnHeaderEdit', this.beans, null),
            action: () => this.showHeaderNameEditor(target, staging),
        };
    }

    public showHeaderNameEditor(target: EditTarget, staging?: IDeferredColumnStaging): void {
        this.destroyActivePopup();
        this.staging = staging;

        const initialValue = this.getEditableHeaderName(target);
        this.editedName = initialValue;
        const liveApply = this.isLiveApplyMode();

        const popup = this.createBean(
            new ColumnHeaderEditPopup({
                initialValue,
                liveApply,
                onApply: (value) => {
                    const editingTarget = this.editingTarget;
                    // Deferred commit of the unchanged value should not create an override; live mode
                    // (which fires per change) applies everything to match Calculated Columns.
                    if (!editingTarget || (!liveApply && value === this.editedName)) {
                        return;
                    }
                    if (staging) {
                        staging.stageHeaderName(editingTarget, value);
                    } else {
                        this.applyHeaderName(editingTarget, value);
                    }
                },
                onClosed: () => this.destroyActivePopup(),
            })
        );
        this.activePopup = popup;
        this.setEditingTarget(target);
    }

    public refreshEditedName(): void {
        const popup = this.activePopup;
        let target = this.editingTarget;
        if (!popup || !target) {
            return;
        }
        if (!target.isAlive()) {
            // a group the build replaced under its groupId is followed; a removed target detaches the editor
            const replacement = isProvidedColumnGroup(target)
                ? (this.beans.colModel.colDefGroupsById.get(target.groupId) ?? null)
                : null;
            this.setEditingTarget(replacement);
            if (!replacement) {
                return;
            }
            target = replacement;
        }
        const name = this.getEditableHeaderName(target);
        // an unchanged name keeps what the user typed
        if (name === this.editedName) {
            return;
        }
        this.editedName = name;
        if (popup.getValue() !== name) {
            popup.setValue(name);
        }
    }

    public getEditedPanelGroup(): AgProvidedColumnGroup | null {
        const target = this.editingTarget;
        // the grid's own groups are followed by the column build, whatever panel shows them
        return isProvidedColumnGroup(target) && this.beans.colModel.colDefGroupsById.get(target.groupId) !== target
            ? target
            : null;
    }

    public followPanelGroup(group: AgProvidedColumnGroup | null): void {
        this.setEditingTarget(group);
        this.refreshEditedName();
    }

    public closeStagedEditor(): void {
        if (!this.staging) {
            return;
        }
        this.destroyActivePopup();
    }

    private destroyActivePopup(): void {
        if (this.activePopup) {
            this.destroyBean(this.activePopup);
            this.activePopup = null;
        }
        this.staging = undefined;
        this.setEditingTarget(null);
    }

    public override destroy(): void {
        this.destroyActivePopup();
        super.destroy();
    }
}
