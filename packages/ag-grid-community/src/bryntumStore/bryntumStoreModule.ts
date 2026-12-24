import { ClientSideRowModelApiModule, ClientSideRowModelModule } from '../clientSideRowModel/clientSideRowModelModule';
import { BeanStub } from '../context/beanStub';
import type { Module } from '../interfaces/iModule';
import { RenderApiModule } from '../rendering/renderModule';
import { VERSION } from '../version';
import { BryntumStoreSync } from './bryntumStoreSync';
import type { IBryntumStore } from './iBryntumStore';

/**
 * Shows a Bryntum store as the rows of one grid and keeps them in step with it. Pass the result of `with(store)`
 * in the `modules` of `createGrid`. It sets `rowData` and a `getRowId` returning the record id, unless one is provided.
 * @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time.
 */
export const BryntumStoreModule = {
    with(store: IBryntumStore): Module {
        class BryntumStoreBean extends BeanStub {
            private sync: BryntumStoreSync | undefined;

            public postConstruct(): void {
                this.addManagedEventListeners({
                    gridReady: ({ api }) => {
                        this.sync = new BryntumStoreSync(store, api);
                    },
                    gridPreDestroyed: () => this.detach(),
                });
            }

            public override destroy(): void {
                this.detach();
                super.destroy();
            }

            private detach(): void {
                this.sync?.detach();
                this.sync = undefined;
            }
        }

        return {
            moduleName: 'BryntumStore',
            version: VERSION,
            beans: [BryntumStoreBean],
            dependsOn: [ClientSideRowModelModule, ClientSideRowModelApiModule, RenderApiModule],
            gridPlugin: {
                managedOptions: ['rowData'],
                applyOptions: (provided) => ({
                    ...provided,
                    rowData: BryntumStoreSync.getInitialRowData(store),
                    getRowId: provided.getRowId ?? BryntumStoreSync.getDefaultRowId,
                }),
            },
        };
    },
};
