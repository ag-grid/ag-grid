import type { AgColumn } from '../../entities/agColumn';
import type { AgColumnGroup } from '../../entities/agColumnGroup';
import type { HeaderCellCtrlInstanceId } from '../cells/abstractCell/abstractHeaderCellCtrl';
import { _nextHeaderCellInstanceId } from '../cells/abstractCell/abstractHeaderCellCtrl';

/** @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export interface IHeaderAriaCellComp {
    setText(text: string): void;
    setColIndex(ariaColIndex: number): void;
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
    /** The group whose name this repeats; null above a column with no group in this row. */
    public group: AgColumnGroup | null = null;
    private comp: IHeaderAriaCellComp | null = null;
    private text = '';

    constructor(public readonly column: AgColumn) {
        this.instanceId = _nextHeaderCellInstanceId(column);
    }

    public setComp(comp: IHeaderAriaCellComp | null): void {
        this.comp = comp;
        if (comp) {
            comp.setText(this.text);
            comp.setColIndex(this.column.ariaColIndex);
        }
    }

    public setText(text: string): void {
        if (text !== this.text) {
            this.text = text;
            this.comp?.setText(text);
        }
    }

    public refreshColIndex(): void {
        this.comp?.setColIndex(this.column.ariaColIndex);
    }
}

