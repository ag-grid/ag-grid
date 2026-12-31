import { _focusInto, _missing } from 'ag-stack';

import type {
    AgEventTypeParams,
    AgModuleName,
    BeanCollection,
    DetailGridInfo,
    Environment,
    FullWidthRowFocusedEvent,
    GridApi,
    GridOptions,
    IDetailCellRenderer,
    IDetailCellRendererCtrl,
    IDetailCellRendererParams,
    MasterChangedEvent,
    ModuleName,
    RowNode,
    RowSelectedEvent,
    SelectionChangedEvent,
} from 'ag-grid-community';
import { BeanStub, _addGridCommonParams, _isSameRow } from 'ag-grid-community';

export class DetailCellRendererCtrl extends BeanStub implements IDetailCellRendererCtrl {
    private params: IDetailCellRendererParams;

    private comp: IDetailCellRenderer;

    private loadRowDataVersion = 0;

    private refreshStrategy: 'rows' | 'everything' | 'nothing';

    private environment: Environment;

    public wireBeans(beans: BeanCollection): void {
        this.environment = beans.environment;
    }

    public init(comp: IDetailCellRenderer, params: IDetailCellRendererParams): void {
        this.params = params;
        this.comp = comp;

        const doNothingBecauseInsidePinnedSection = params.pinned != null;
        if (doNothingBecauseInsidePinnedSection) {
            return;
        }

        this.setAutoHeightClasses();
        this.setupRefreshStrategy();
        this.createDetailGrid();
        this.loadRowData();

        this.addManagedEventListeners({ fullWidthRowFocused: this.onFullWidthRowFocused.bind(this) });
    }

    private onFullWidthRowFocused(e: FullWidthRowFocusedEvent): void {
        const params = this.params;
        const row = { rowIndex: params.node.rowIndex!, rowPinned: params.node.rowPinned! };
        const eventRow = { rowIndex: e.rowIndex!, rowPinned: e.rowPinned! };
        const isSameRow = _isSameRow(row, eventRow);

        if (!isSameRow) {
            return;
        }

        _focusInto(this.comp.getGui(), e.fromBelow);
    }

    private setAutoHeightClasses(): void {
        const autoHeight = this.gos.get('detailRowAutoHeight');

        const parentClass = autoHeight ? 'ag-details-row-auto-height' : 'ag-details-row-fixed-height';
        const detailClass = autoHeight ? 'ag-details-grid-auto-height' : 'ag-details-grid-fixed-height';

        const comp = this.comp;
        comp.toggleCss(parentClass, true);
        comp.toggleDetailGridCss(detailClass, true);
    }

    private setupRefreshStrategy(): void {
        const providedStrategy = this.params.refreshStrategy;

        const validSelection =
            providedStrategy == 'everything' || providedStrategy == 'nothing' || providedStrategy == 'rows';
        if (validSelection) {
            this.refreshStrategy = providedStrategy;
            return;
        }

        if (providedStrategy != null) {
            this.warn(170, { providedStrategy });
        }

        this.refreshStrategy = 'rows';
    }

    private createDetailGrid(): void {
        const { params, gos } = this;
        if (_missing(params.detailGridOptions)) {
            this.warn(171);
            return;
        }

        const masterTheme = gos.get('theme');
        const detailTheme = params.detailGridOptions.theme;
        if (detailTheme && detailTheme !== masterTheme) {
            this.warn(267);
        }

        const gridOptions: GridOptions = {
            themeStyleContainer: this.environment.eStyleContainer,
            ...params.detailGridOptions,
            theme: masterTheme,
        };

        const autoHeight = gos.get('detailRowAutoHeight');
        if (autoHeight) {
            gridOptions.domLayout = 'autoHeight';
        }

        this.comp.setDetailGrid(gridOptions);
    }

    public registerDetailWithMaster(api: GridApi): void {
        const {
            params,
            beans: { selectionSvc, findSvc, expansionSvc },
        } = this;
        const rowId = params.node.id!;
        const masterGridApi = params.api;

        const gridInfo: DetailGridInfo = {
            id: rowId,
            api,
        };

        const rowNode = params.node as RowNode;

        // register with api if the master api is still alive
        if (masterGridApi.isDestroyed()) {
            return;
        }
        masterGridApi.addDetailGridInfo(rowId, gridInfo);

        // register with node
        rowNode.detailGridInfo = gridInfo;

        const masterNode = rowNode.parent!;

        const syncDetailSelectionState = () => {
            selectionSvc?.setDetailSelectionState(masterNode, params.detailGridOptions, api);
        };

        findSvc?.registerDetailGrid(rowNode, api);

        function onDetailSelectionChanged(event: SelectionChangedEvent) {
            if (event.source === 'rowDataChanged' || !masterNode) {
                return;
            }
            selectionSvc?.refreshMasterNodeState(masterNode);
        }

        function adjustDetailsOnExpandOrCollapseAll({ source }: AgEventTypeParams['expandOrCollapseAll']) {
            if (api.isDestroyed()) {
                return;
            }
            if (source === 'expandAll') {
                return api.expandAll();
            }
            if (source === 'collapseAll') {
                return api.collapseAll();
            }
        }

        function onMasterRowSelected({ node, source }: RowSelectedEvent) {
            if (node !== masterNode || source === 'masterDetail' || api.isDestroyed()) {
                return;
            }

            syncDetailSelectionState();
        }

        // initialise selection and expandAll state
        api.addEventListener('firstDataRendered', () => {
            if (!this.isAlive() || api.isDestroyed() || masterGridApi.isDestroyed()) {
                return;
            }

            syncDetailSelectionState();

            api.addEventListener('selectionChanged', onDetailSelectionChanged);
            masterGridApi.addEventListener('rowSelected', onMasterRowSelected);
            const sharedApiModuleName = 'CsrmSsrmSharedApi' satisfies ModuleName;
            const asAgModuleName = `${sharedApiModuleName}Module` as AgModuleName;
            if (api.isModuleRegistered(asAgModuleName)) {
                masterGridApi.addEventListener('expandOrCollapseAll', adjustDetailsOnExpandOrCollapseAll);
                expansionSvc?.setDetailsExpansionState(api);
            }
        });

        // the place for these destructors is looking for a new home, so if you have a better idea where to put them - feel free
        // we are undecided if they should live on detailCellRenderer or here in the ctrl
        this.addManagedListeners(masterNode, {
            masterChanged: (event: MasterChangedEvent) => {
                if (!event.node.master) {
                    this.onDestroy(gridInfo);
                }
            },
        });

        this.addDestroyFunc(() => {
            // listeners on the master api are not torn down with this detail grid, unlike ones on its own api
            if (!masterGridApi.isDestroyed()) {
                masterGridApi.removeEventListener('rowSelected', onMasterRowSelected);
                masterGridApi.removeEventListener('expandOrCollapseAll', adjustDetailsOnExpandOrCollapseAll);
            }
            this.onDestroy(gridInfo);
        });
    }

    private onDestroy(gridInfo: DetailGridInfo) {
        const { params } = this;
        const rowNode = params.node as RowNode;
        const masterGridApi = params.api;

        // the gridInfo can be stale if a refresh happens and
        // a new row is created before the old one is destroyed.
        if (rowNode.detailGridInfo !== gridInfo) {
            return;
        }
        // a row reloaded under the same id may have registered its own detail grid under that id meanwhile
        const rowId = rowNode.id!;
        if (!masterGridApi.isDestroyed() && masterGridApi.getDetailGridInfo(rowId) === gridInfo) {
            masterGridApi.removeDetailGridInfo(rowId); // unregister from api
        }
        rowNode.detailGridInfo = null; // unregister from node
    }

    private loadRowData(): void {
        // in case a refresh happens before the last refresh completes (as we depend on async
        // application logic) we keep track on what the latest call was.
        this.loadRowDataVersion++;
        const versionThisCall = this.loadRowDataVersion;

        const params = this.params;
        if (params.detailGridOptions?.rowModelType === 'serverSide') {
            const node = params.node as RowNode;
            node.detailGridInfo?.api?.refreshServerSide({ purge: true });
            return;
        }

        const userFunc = params.getDetailRowData;
        if (!userFunc) {
            this.warn(172);
            return;
        }

        const successCallback = (rowData: any[]) => {
            const mostRecentCall = this.loadRowDataVersion === versionThisCall;
            if (mostRecentCall && this.isAlive()) {
                this.comp.setRowData(rowData);

                // firstDataRendered can fire before detail row data is applied. Re-apply
                // tracked detail selection immediately after rowData is set to avoid losing
                // master-detail selection restoration on re-expand.
                const detailNode = params.node as RowNode;
                const detailApi = detailNode.detailGridInfo?.api;
                const masterNode = detailNode.parent;
                const rowSelection = this.gos.get('rowSelection');
                const masterSelectsDetail =
                    !!rowSelection && typeof rowSelection === 'object' && rowSelection.masterSelects === 'detail';
                if (detailApi && masterNode && masterSelectsDetail) {
                    this.beans.selectionSvc?.setDetailSelectionState(masterNode, params.detailGridOptions, detailApi);
                }
            }
        };

        const funcParams = {
            node: params.node,
            // we take data from node, rather than params.data
            // as the data could have been updated with new instance
            data: params.node.data,
            successCallback: successCallback,
            context: _addGridCommonParams(this.gos, {}).context,
        };
        userFunc(funcParams);
    }

    public refresh(): boolean {
        const GET_GRID_TO_REFRESH = false;
        const GET_GRID_TO_DO_NOTHING = true;

        // an embedded full width row's pinned sections hold no detail grid
        if (this.params.pinned != null) {
            return GET_GRID_TO_DO_NOTHING;
        }

        switch (this.refreshStrategy) {
            // ignore this refresh, make grid think we've refreshed but do nothing
            case 'nothing':
                return GET_GRID_TO_DO_NOTHING;
            // grid will destroy and recreate the cell
            case 'everything':
                return GET_GRID_TO_REFRESH;
        }

        // do the refresh here, and tell the grid to do nothing
        this.loadRowData();
        return GET_GRID_TO_DO_NOTHING;
    }
}
