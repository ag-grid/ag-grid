import { describe, expect, it } from 'vitest';

import { type ExampleUsage, formatExampleUsage, getExampleUsage, getUsagesToShow } from './exampleUsage';

const typescriptMain = `
import { ClientSideRowModelModule, ColDef, ColumnApiModule, GridOptions, ModuleRegistry, createGrid } from 'ag-grid-community';
import type { IOlympicData } from './interfaces';

ModuleRegistry.registerModules([ColumnApiModule, ClientSideRowModelModule]);

const gridOptions: GridOptions<IOlympicData> = { columnDefs: [] };
createGrid(document.querySelector('#myGrid')!, gridOptions);
`;

const reactMain = `
'use client';
import React, { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { AgGridReact, AgGridProvider } from 'ag-grid-react';
import { ClientSideRowModelModule, ColDef, ColumnApiModule } from 'ag-grid-community';

const modules = [ColumnApiModule, ClientSideRowModelModule];

const GridExample = () => (
    <AgGridProvider modules={modules}>
        <AgGridReact columnDefs={[]} />
    </AgGridProvider>
);

createRoot(document.getElementById('root')!).render(<StrictMode><GridExample /></StrictMode>);
`;

describe('getExampleUsage', () => {
    it('reads packages, createGrid and registered modules from a JavaScript example', () => {
        expect(getExampleUsage({ code: typescriptMain, fileName: 'main.ts', internalFramework: 'typescript' })).toEqual(
            {
                packages: ['ag-grid-community'],
                component: 'createGrid',
                modules: ['ColumnApiModule', 'ClientSideRowModelModule'],
            }
        );
    });

    it('reads the modules a React example gives AgGridProvider', () => {
        expect(
            getExampleUsage({ code: reactMain, fileName: 'index.tsx', internalFramework: 'reactFunctionalTs' })
        ).toEqual({
            packages: ['ag-grid-react', 'ag-grid-community'],
            component: 'AgGridReact',
            modules: ['ColumnApiModule', 'ClientSideRowModelModule'],
        });
    });

    it('reads modules passed inline as a prop', () => {
        const code = `
import { AgGridReact, AgGridProvider } from 'ag-grid-react';
import { AllCommunityModule } from 'ag-grid-community';
const App = () => <AgGridProvider modules={[AllCommunityModule]}><AgGridReact /></AgGridProvider>;
`;
        expect(
            getExampleUsage({ code, fileName: 'index.tsx', internalFramework: 'reactFunctionalTs' })?.modules
        ).toEqual(['AllCommunityModule']);
    });

    it('keeps a module configured with `.with()` as the example writes it, and lists every AG package', () => {
        const code = `
import { AgGridAngular } from 'ag-grid-angular';
import { ClientSideRowModelModule, ModuleRegistry } from 'ag-grid-community';
import { IntegratedChartsModule } from 'ag-grid-enterprise';
import { AgChartsEnterpriseModule } from 'ag-charts-enterprise';
import 'ag-grid-community/styles/ag-grid.css';

ModuleRegistry.registerModules([ClientSideRowModelModule, IntegratedChartsModule.with(AgChartsEnterpriseModule)]);
`;
        expect(getExampleUsage({ code, fileName: 'app.component.ts', internalFramework: 'angular' })).toEqual({
            packages: ['ag-grid-angular', 'ag-grid-community', 'ag-grid-enterprise', 'ag-charts-enterprise'],
            component: 'AgGridAngular',
            modules: ['ClientSideRowModelModule', 'IntegratedChartsModule.with(AgChartsEnterpriseModule)'],
        });
    });

    it('accepts createGrid from ag-grid-enterprise', () => {
        const code = `
import { ModuleRegistry, ServerSideRowModelModule, createGrid } from 'ag-grid-enterprise';
ModuleRegistry.registerModules([ServerSideRowModelModule]);
`;
        expect(getExampleUsage({ code, fileName: 'main.ts', internalFramework: 'typescript' })).toEqual({
            packages: ['ag-grid-enterprise'],
            component: 'createGrid',
            modules: ['ServerSideRowModelModule'],
        });
    });

    it.each([
        [
            'a module list it cannot follow',
            `import { ModuleRegistry, PaginationModule, ValidationModule, createGrid } from 'ag-grid-community';
ModuleRegistry.registerModules([PaginationModule, ...(process.env.NODE_ENV !== 'production' ? [ValidationModule] : [])]);`,
        ],
        [
            'modules registered from a variable',
            `import { ClientSideRowModelModule, ModuleRegistry, createGrid } from 'ag-grid-community';
const list = [ClientSideRowModelModule];
ModuleRegistry.registerModules(list);`,
        ],
        [
            'an imported module it never sees registered',
            `import { ClientSideRowModelModule, ModuleRegistry, TextFilterModule, createGrid } from 'ag-grid-community';
ModuleRegistry.registerModules([ClientSideRowModelModule]);`,
        ],
        [
            'a module that is not imported from an AG package',
            `import { ModuleRegistry, createGrid } from 'ag-grid-community';
import { MyModule } from './myModule';
ModuleRegistry.registerModules([MyModule]);`,
        ],
        [
            'no modules',
            `import { createGrid } from 'ag-grid-community';
createGrid(div, {});`,
        ],
        [
            'no grid component for the framework',
            `import { ClientSideRowModelModule, ModuleRegistry } from 'ag-grid-community';
ModuleRegistry.registerModules([ClientSideRowModelModule]);`,
        ],
    ])('returns nothing for %s', (_, code) => {
        expect(getExampleUsage({ code, fileName: 'main.ts', internalFramework: 'typescript' })).toBeUndefined();
    });

    it('needs the component of the framework it reads for', () => {
        expect(
            getExampleUsage({ code: typescriptMain, fileName: 'main.ts', internalFramework: 'vue3' })
        ).toBeUndefined();
    });
});

describe('formatExampleUsage', () => {
    const usage: ExampleUsage = {
        packages: ['ag-grid-react', 'ag-grid-community'],
        component: 'AgGridReact',
        modules: ['ColumnApiModule', 'ClientSideRowModelModule'],
    };

    it('writes packages, component and modules on one line', () => {
        expect(formatExampleUsage(usage)).toBe(
            'Uses: ag-grid-react, ag-grid-community · AgGridReact · ColumnApiModule, ClientSideRowModelModule'
        );
    });

    it('formats each name', () => {
        expect(formatExampleUsage(usage, (name) => `\`${name}\``)).toBe(
            'Uses: `ag-grid-react`, `ag-grid-community` · `AgGridReact` · `ColumnApiModule`, `ClientSideRowModelModule`'
        );
    });
});

describe('getUsagesToShow', () => {
    const usageA: ExampleUsage = { packages: ['ag-grid-community'], component: 'createGrid', modules: ['AModule'] };
    const usageB: ExampleUsage = { packages: ['ag-grid-community'], component: 'createGrid', modules: ['BModule'] };

    it('shows the line once, with the first example, when every example uses the same things', () => {
        const usages = getUsagesToShow([
            { name: 'first', usage: usageA },
            { name: 'second', usage: { ...usageA, modules: [...usageA.modules] } },
        ]);
        expect(Array.from(usages)).toEqual([['first', usageA]]);
    });

    it('shows each example its own line when they differ', () => {
        const usages = getUsagesToShow([
            { name: 'first', usage: usageA },
            { name: 'second', usage: usageA },
            { name: 'third', usage: usageB },
        ]);
        expect(Array.from(usages.keys())).toEqual(['first', 'second', 'third']);
    });

    it('shows nothing for an example it could not read, and does not treat the rest as all the same', () => {
        const usages = getUsagesToShow([
            { name: 'first', usage: usageA },
            { name: 'unreadable', usage: undefined },
            { name: 'third', usage: usageA },
        ]);
        expect(Array.from(usages.keys())).toEqual(['first', 'third']);
    });

    it('shows nothing when there are no examples', () => {
        expect(getUsagesToShow([]).size).toBe(0);
    });
});
