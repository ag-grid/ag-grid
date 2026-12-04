import type { IconValue } from 'ag-stack';
import { _isNodeOrElement, _loadTemplate } from 'ag-stack';

import type { BeanCollection } from '../context/context';
import type { AgColumn } from '../entities/agColumn';
import { _createElement } from './element';
import { ICON_NAME_TO_VALUE } from './iconNameToValue';

// Every non-deprecated name here must also be listed under "Icon Names" on the custom-icons docs page;
// documentation/ag-grid-docs/src/utils/customIconsDocs.test.ts fails until it is.
export type IconName =
    | 'menuMoveLeft'
    | 'menuMoveRight'
    | 'menuMoveUp'
    | 'menuMoveDown'
    | 'columnGroupOpened'
    | 'columnGroupClosed'
    | 'columnSelectClosed'
    | 'columnSelectOpen'
    | 'columnSelectIndeterminate'
    | 'accordionClosed'
    | 'accordionOpen'
    | 'accordionIndeterminate'
    | 'columnMovePin'
    | 'columnMoveHide'
    | 'columnMoveMove'
    | 'columnMoveLeft'
    | 'columnMoveRight'
    | 'columnMoveGroup'
    | 'columnMoveValue'
    | 'columnMovePivot'
    | 'dropNotAllowed'
    | 'groupContracted'
    | 'groupExpanded'
    | 'setFilterGroupClosed'
    | 'setFilterGroupOpen'
    | 'setFilterGroupIndeterminate'
    | 'setFilterLoading'
    | 'chart'
    | 'close'
    | 'cancel'
    | 'check'
    | 'first'
    | 'previous'
    | 'next'
    | 'last'
    | 'linked'
    | 'unlinked'
    | 'colorPicker' // deprecated v33
    | 'groupLoading'
    | 'overlayLoading'
    | 'overlayExporting'
    | 'menu'
    | 'legacyMenu'
    | 'loadingMenuItems'
    | 'menuAlt'
    | 'filter'
    | 'filterActive'
    | 'filterAdd'
    | 'filterCardExpand'
    | 'filterCardCollapse'
    | 'filterCardEditing'
    | 'filterTab'
    | 'filtersToolPanel'
    | 'columns'
    | 'columnsToolPanel'
    | 'calculatedColumnAdd'
    | 'calculatedColumnEdit'
    | 'calculatedColumnRemove'
    | 'columnDuplicate'
    | 'columnRemove'
    | 'columnHeaderEdit'
    | 'maximize'
    | 'minimize'
    | 'menuPin'
    | 'menuValue'
    | 'showValuesAs'
    | 'menuAddRowGroup'
    | 'menuRemoveRowGroup'
    | 'clipboardCopy'
    | 'clipboardCut'
    | 'clipboardPaste'
    | 'pivotPanel'
    | 'rowGroupPanel'
    | 'valuePanel'
    | 'columnDrag'
    | 'rowDrag'
    | 'rowPin'
    | 'rowPinTop'
    | 'rowPinBottom'
    | 'rowUnpin'
    | 'save'
    | 'csvExport'
    | 'excelExport'
    | 'pdfExport'
    | 'smallDown' // deprecated v33
    | 'selectOpen'
    | 'selectSelected'
    | 'richSelectOpen'
    | 'richSelectSelected'
    | 'richSelectRemove'
    | 'richSelectLoading'
    | 'smallLeft' // deprecated v33
    | 'smallRight' // deprecated v33
    | 'panelDelimiter'
    | 'panelDelimiterRtl'
    | 'subMenuOpen'
    | 'subMenuOpenRtl'
    | 'smallUp' // deprecated v33
    | 'sortAscending'
    | 'sortDescending'
    | 'sortAbsoluteAscending'
    | 'sortAbsoluteDescending'
    | 'sortUnSort'
    | 'advancedFilterBuilder'
    | 'advancedFilterBuilderDrag'
    | 'advancedFilterBuilderInvalid'
    | 'advancedFilterBuilderMoveUp'
    | 'advancedFilterBuilderMoveDown'
    | 'advancedFilterBuilderAdd'
    | 'advancedFilterBuilderRemove'
    | 'advancedFilterBuilderSelectOpen'
    | 'chartsMenu'
    | 'chartsMenuEdit'
    | 'chartsMenuAdvancedSettings'
    | 'chartsMenuAdd'
    | 'chartsColorPicker'
    | 'chartsThemePrevious'
    | 'chartsThemeNext'
    | 'chartsDownload'
    | 'ensureColumnVisible'
    | 'search'
    | 'document'
    | 'calculatedColumnsHeader'
    | 'checkboxChecked' // deprecated v33
    | 'checkboxIndeterminate' // deprecated v33
    | 'checkboxUnchecked' // deprecated v33
    | 'radioButtonOn' // deprecated v33
    | 'radioButtonOff'; // deprecated v33

export type Icons = { [key: string]: ((...args: any[]) => any) | string };

/**
 * A provided icon's CSS name (e.g. `'filter-remove'`), a grid icon name (e.g. `'csvExport'`),
 * or a custom key from the `icons` grid option. A grid icon name picks up any override set for it
 * in the `icons` grid option.
 */
export type IconKey = IconName | IconValue | (string & {});

/**
 * If icon provided, use this (either a string, or a function callback).
 * if not, then use the default icon from the theme.
 * Technically `iconName` could be any string, if using user-provided icons map.
 * However, in most cases we're providing a specific icon name, so better to have type-checking.
 * @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time.
 */
export function _createIcon(iconName: IconName, beans: BeanCollection, column: AgColumn | null): Element {
    const iconContents = _createIconNoSpan(iconName, beans, column);

    if (iconContents) {
        const { className } = iconContents;
        if (
            (typeof className === 'string' && className.includes('ag-icon')) ||
            (typeof className === 'object' && className['ag-icon'])
        ) {
            return iconContents;
        }
    }

    const eResult = _createElement({ tag: 'span' });
    eResult.appendChild(iconContents!);

    return eResult;
}

/**
 * Technically `iconName` could be any string, if using user-provided icons map.
 * However, in most cases we're providing a specific icon name, so better to have type-checking.
 * @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time.
 */
export function _createIconNoSpan(
    iconName: IconName,
    beans: BeanCollection,
    column?: AgColumn | null
): Element | undefined {
    let userProvidedIcon: ((...args: any[]) => any) | string | null = null;

    if (iconName === 'smallDown') {
        beans.log.warn(262);
    } else if (iconName === 'smallLeft') {
        beans.log.warn(263);
    } else if (iconName === 'smallRight') {
        beans.log.warn(264);
    }

    // check col for icon first
    const icons: any = column?.colDef.icons;

    if (icons) {
        userProvidedIcon = icons[iconName];
    }

    // if not in col, try grid options
    if (beans.gos && !userProvidedIcon) {
        const optionsIcons = beans.gos.get('icons');
        if (optionsIcons) {
            userProvidedIcon = optionsIcons[iconName];
        }
    }

    // now if user provided, use it
    if (userProvidedIcon) {
        let rendererResult: any;

        if (typeof userProvidedIcon === 'function') {
            rendererResult = userProvidedIcon();
        } else if (typeof userProvidedIcon === 'string') {
            rendererResult = userProvidedIcon;
        } else {
            beans.log.warn(38, { iconName });
            return undefined;
        }

        if (typeof rendererResult === 'string') {
            return _loadTemplate(rendererResult);
        }

        if (_isNodeOrElement(rendererResult)) {
            return rendererResult as Element;
        }

        beans.log.warn(133, { iconName });
        return undefined;
    } else {
        const iconValue: IconValue | undefined = ICON_NAME_TO_VALUE[iconName];
        if (!iconValue) {
            beans.validation?.validateIcon(iconName);
        }

        return _createElement({
            tag: 'span',
            cls: `ag-icon ag-icon-${iconValue ?? iconName}`,
            role: 'presentation',
            attrs: { unselectable: 'on' },
        });
    }
}
