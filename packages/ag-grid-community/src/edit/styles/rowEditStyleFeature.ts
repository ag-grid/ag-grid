import type { BeanCollection } from '../../context/context';
import type { RowNode } from '../../entities/rowNode';
import type { EditRow } from '../../interfaces/iEditModelService';
import type { RowCtrl } from '../../rendering/row/rowCtrl';
import { _hasEdits, _hasLeafEdits, _hasPinnedEdits } from './style-utils';

/** A row's edit classes, each one's bit in `RowGui.editStyles` its index; the inline pair is for Material theme. */
const ROW_EDIT_CLASSES = [
    'ag-row-editing',
    'ag-row-batch-edit',
    'ag-row-inline-editing',
    'ag-row-not-inline-editing',
    'ag-row-editing-invalid',
];
const ROW_EDITING = 1;
const ROW_BATCH_EDIT = 2;
const ROW_INLINE_EDITING = 4;
const ROW_NOT_INLINE_EDITING = 8;
const ROW_EDITING_INVALID = 16;

export function _applyRowEditStyles(beans: BeanCollection, rowCtrl: RowCtrl): void {
    const rowGui = rowCtrl.getGui();
    if (!rowGui) {
        return;
    }
    const styles = getRowEditStyles(beans, rowCtrl.rowNode);
    const applied = rowGui.editStyles;
    if (styles === applied) {
        return;
    }
    rowGui.editStyles = styles;
    const rowComp = rowGui.rowComp;
    const changed = styles ^ applied;
    for (let i = 0; i < ROW_EDIT_CLASSES.length; ++i) {
        const bit = 1 << i;
        if ((changed & bit) !== 0) {
            rowComp.toggleCss(ROW_EDIT_CLASSES[i], (styles & bit) !== 0);
        }
    }
}

function getRowEditStyles(beans: BeanCollection, rowNode: RowNode): number {
    const editModelSvc = beans.editModelSvc!;
    let editNode = rowNode;
    let edits = editModelSvc.getEditRow(editNode);
    if (!edits && rowNode.pinnedSibling) {
        editNode = rowNode.pinnedSibling;
        edits = editModelSvc.getEditRow(editNode);
    }
    if (!edits || !hasRowEdits(beans, editNode, edits)) {
        return ROW_NOT_INLINE_EDITING;
    }
    if (beans.gos.get('editType') !== 'fullRow') {
        return ROW_INLINE_EDITING;
    }
    let styles = ROW_INLINE_EDITING | ROW_EDITING;
    if (beans.editSvc?.isBatchEditing()) {
        styles |= ROW_BATCH_EDIT;
    }
    if (editModelSvc.getRowValidationModel().hasRowValidation({ rowNode })) {
        styles |= ROW_EDITING_INVALID;
    }
    return styles;
}

function hasRowEdits(beans: BeanCollection, rowNode: RowNode, edits: EditRow): boolean {
    for (const column of edits.keys()) {
        const position = { rowNode, column };
        if (_hasEdits(beans, position, true) || _hasLeafEdits(beans, position) || _hasPinnedEdits(beans, position)) {
            return true;
        }
    }
    return false;
}
