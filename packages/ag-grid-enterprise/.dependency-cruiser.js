/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
    forbidden: [
        {
            name: 'excel-core-isolated',
            comment:
                'The Excel export core is plain data in, bytes out. It cannot depend on the grid adapter or other enterprise code.',
            severity: 'error',
            from: { path: '^src/excelExport/core/' },
            to: { path: '^src/', pathNot: '^src/excelExport/core/' },
        },
        {
            name: 'excel-core-no-grid',
            comment: 'The Excel export core cannot import ag-grid-community. Only ag-stack/core is allowed.',
            severity: 'error',
            from: { path: '^src/excelExport/core/' },
            to: { path: ['ag-grid-community', 'ag-grid-enterprise'] },
        },
    ],
    options: {
        doNotFollow: { path: 'node_modules' },
        tsPreCompilationDeps: true,
        tsConfig: { fileName: 'tsconfig.json' },
    },
};
