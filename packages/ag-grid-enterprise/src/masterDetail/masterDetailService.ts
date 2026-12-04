import { _exists, _observeResize } from 'ag-stack';

import type {
    BeanName,
    DetailGridInfo,
    IMasterDetailService,
    NamedBean,
    RowCtrl,
    _ChangedRowNodes,
    _GridOptionReactions,
    _ReactionSlot,
    _RefreshModelParams,
} from 'ag-grid-community';
import {
    BeanStub,
    DETAIL_ROW_ID_PREFIX,
    RowNode,
    _getClientSideRowModel,
    _isClientSideRowModel,
    _isServerSideRowModel,
} from 'ag-grid-community';

const MASTER_DETAIL_OPTION_REACTIONS = { enabled: ['masterDetail'] } satisfies _GridOptionReactions;

export class MasterDetailService extends BeanStub<'masterChanged'> implements NamedBean, IMasterDetailService {
    beanName: BeanName = 'masterDetailSvc' as const;

    public store: { [id: string]: DetailGridInfo | undefined } = {};

    private csrm: boolean;
    private ssrm: boolean;
    /** `masterDetail` changed: the next rows refresh makes every row a master or not again. */
    private mastersOutdated = false;
    /** With the server-side row model and `masterDetail` on, a row whose data changes is asked `isRowMaster` again. */
    private followsServerSideData = false;

    private isEnabled(): boolean {
        return this.gos.get('masterDetail');
    }

    public optionReactions: _ReactionSlot<typeof MASTER_DETAIL_OPTION_REACTIONS>;

    public postConstruct(): void {
        const gos = this.gos;
        this.csrm = _isClientSideRowModel(gos);
        this.ssrm = _isServerSideRowModel(gos);
        this.optionReactions = this.beans.syncSvc.reactions.add(MASTER_DETAIL_OPTION_REACTIONS, ['rows']);
        this.followServerSideData();
    }

    public applyOptions(): void {
        if (this.csrm) {
            this.mastersOutdated = true;
        } else {
            this.followServerSideData();
        }
    }

    private followServerSideData(): void {
        this.followsServerSideData = this.ssrm && this.isEnabled();
    }

    public onRowDataChanged(rowNode: RowNode): void {
        if (!this.followsServerSideData) {
            return;
        }
        this.setMaster(rowNode, false, true);
    }

    public refreshModel(params: _RefreshModelParams) {
        if (this.mastersOutdated) {
            this.mastersOutdated = false;
            this.setMasters(null);
            return;
        }

        if (params.rowDataUpdated) {
            this.setMasters(params.changedRowNodes);
        }
    }

    public setMaster(row: RowNode, created: boolean, updated: boolean): void {
        const oldMaster = row.master;
        const enabled = this.isEnabled();
        let newMaster = enabled;

        const gos = this.gos;
        const isRowMaster = gos.get('isRowMaster');
        const treeData = gos.get('treeData');

        if (enabled) {
            if (created || updated) {
                if (isRowMaster) {
                    const data = row.data;
                    newMaster = !!data && !!isRowMaster(data);
                }
            } else {
                newMaster = oldMaster;
            }
        }

        if (!treeData) {
            // Note that with treeData the initialization of the expansed state is delegated to treeGroupStrategy
            if (
                (newMaster && created) ||
                // if changing AWAY from master, forget current state
                (!newMaster && oldMaster)
            ) {
                row._expanded ??= null;
            }
        }

        if (newMaster !== oldMaster) {
            row.master = newMaster;
            row.dispatchRowEvent('masterChanged');
            this.dispatchLocalEvent({ type: 'masterChanged' });
        }
    }

    public hasExpandableMasterRows(): boolean {
        const rootNode = this.beans.rowModel.rootNode;
        return !!(
            rootNode?._leafs?.some((row) => row.master && row.isExpandable()) ||
            rootNode?.childStore?.hasExpandableMasterRows()
        );
    }

    private setMasters(changedRowNodes: _ChangedRowNodes | null | undefined): void {
        if (changedRowNodes) {
            for (const node of changedRowNodes.updates) {
                this.setMaster(node, false, true);
            }
            for (const node of changedRowNodes.adds) {
                this.setMaster(node, true, false);
            }
        } else {
            const allLeafChildren = _getClientSideRowModel(this.beans)?.rootNode?._leafs;
            if (allLeafChildren) {
                for (let i = 0, len = allLeafChildren.length; i < len; ++i) {
                    this.setMaster(allLeafChildren[i], true, false);
                }
            }
        }
    }

    /** Used by flatten stage to get or create a detail node from a master node */
    public getDetail(masterNode: RowNode): RowNode | null {
        if (!masterNode.master || !masterNode.expanded) {
            return null;
        }

        let detailNode = masterNode.detailNode;
        if (detailNode) {
            return detailNode;
        }

        detailNode = new RowNode(this.beans);
        detailNode.detail = true;
        detailNode.selectable = false;
        detailNode.parent = masterNode;

        if (_exists(masterNode.id)) {
            detailNode.id = DETAIL_ROW_ID_PREFIX + masterNode.id;
        }

        detailNode.data = masterNode.data;
        detailNode.level = masterNode.level + 1;
        masterNode.detailNode = detailNode;

        return detailNode;
    }

    public setupDetailRowAutoHeight(rowCtrl: RowCtrl, eDetailGui: HTMLElement): void {
        const { gos, beans } = this;
        if (!gos.get('detailRowAutoHeight')) {
            return;
        }

        const checkRowSizeFunc = () => {
            const clientHeight = eDetailGui.clientHeight;

            // if the UI is not ready, the height can be 0, which we ignore, as otherwise a flicker will occur
            // as UI goes from the default height, to 0, then to the real height as UI becomes ready. this means
            // it's not possible for have 0 as auto-height, however this is an improbable use case, as even an
            // empty detail grid would still have some styling around it giving at least a few pixels.
            if (clientHeight != null && clientHeight > 0) {
                // we do the update in a timeout, to make sure we are not calling from inside the grid
                // doing another update
                const updateRowHeightFunc = () => {
                    const { rowModel, environment } = this.beans;
                    const { rowNode } = rowCtrl;
                    // the row uses border-box sizing, so the border width must be added
                    rowNode.setRowHeight(clientHeight + environment.getRowBorderWidth());
                    if (_isClientSideRowModel(gos, rowModel) || _isServerSideRowModel(gos, rowModel)) {
                        rowModel.onRowHeightChanged();
                    }
                };
                window.setTimeout(updateRowHeightFunc, 0);
            }
        };

        const resizeObserverDestroyFunc = _observeResize(beans, eDetailGui, checkRowSizeFunc);

        rowCtrl.addDestroyFunc(resizeObserverDestroyFunc);

        checkRowSizeFunc();
    }

    public override destroy(): void {
        this.store = {};
        super.destroy();
    }
}
