import type { Framework } from '@ag-grid-types';
import { FRAMEWORKS } from '@constants';

import { transform } from './snippetTransformer';

const supportedFrameworks = FRAMEWORKS;

// Utility method to verify snippets match saved snapshots for all frameworks and options
const runSnippetFrameworkTests = (snippetToTest: string) => {
    // no options supplied
    test.each(supportedFrameworks)(`it should create '%s' snippets`, (framework: Framework) => {
        const options = {};
        const generatedSnippet = transform(snippetToTest, framework, options);
        expect(generatedSnippet).toMatchSnapshot();
    });

    // (suppressFrameworkContext = true)
    test.each(supportedFrameworks)(
        `it should create '%s' snippets without framework context`,
        (framework: Framework) => {
            const options = { suppressFrameworkContext: true };
            const generatedSnippet = transform(snippetToTest, framework, options);
            expect(generatedSnippet).toMatchSnapshot();
        }
    );

    // (spaceBetweenProperties = true)
    test.each(supportedFrameworks)(
        `it should create '%s' snippets with space between properties`,
        (framework: Framework) => {
            const options = { spaceBetweenProperties: true };
            const generatedSnippet = transform(snippetToTest, framework, options);
            expect(generatedSnippet).toMatchSnapshot();
        }
    );

    // (suppressFrameworkContext = true, spaceBetweenProperties = true)
    test.each(supportedFrameworks)(
        `it should create '%s' snippets without framework context and space between properties`,
        (framework: Framework) => {
            const options = { suppressFrameworkContext: true, spaceBetweenProperties: true };
            const generatedSnippet = transform(snippetToTest, framework, options);
            expect(generatedSnippet).toMatchSnapshot();
        }
    );
};

// These tests are run for each framework!
describe('Snippet Component', () => {
    describe('given simple column definitions', () => {
        runSnippetFrameworkTests(
            `const gridOptions = {
    // define 3 columns
    columnDefs: [
        { headerName: 'A', field: 'a' },
        { headerName: 'B', field: 'b' },
        { headerName: 'C', field: 'c' },
    ]
}`
        );
    });

    describe('given column definitions with group columns', () => {
        runSnippetFrameworkTests(
            `const gridOptions = {
    // 2 levels of grouping
    columnDefs: [
        {
            headerName: 'G1',
            children: [
                { headerName: 'C1', field: 'c1' },
                {
                    headerName: 'G2',
                    children: [
                        { headerName: 'C2', field: 'c2' },
                        { headerName: 'C3', field: 'c3' },
                    ],
                },
                { headerName: 'C4', field: 'c4' },
            ],
        },
    ]
}`
        );
    });

    describe('given col defs with arrow function properties', () => {
        runSnippetFrameworkTests(
            `const gridOptions = {
    columnDefs: [
        {
            field: 'country',
            // col span is 2 for rows with Russia, but 1 for everything else
            colSpan: params => params.data.country === 'Russia' ? 2 : 1,
        },        
    ],
}`
        );
    });

    describe('given a type assertion on an object property', () => {
        runSnippetFrameworkTests(
            `const gridOptions = {
    columnDefs: [
        {
            field: 'age',
            filterParams: {
                filterOptions: ['greaterThan', 'lessThan'],
            } as NumberFilterUserParams,
        },
    ],
    detailCellRendererParams: {
        getDetailRowData: params => params.successCallback([]),
    } as DetailCellRendererUserParams,
}`
        );
    });

    describe('given a mix of grid options', () => {
        runSnippetFrameworkTests(
            `const gridOptions = {
    // columnDefs property (special)
    columnDefs: [
        { headerName: 'A', field: 'a' },
        { headerName: 'B', field: 'b' },
        { headerName: 'C', field: 'c' },
    ],
    // object property
    defaultColDef: {
        // set every column width
        width: 100,
    },
    rowSelection: { mode: 'singleRow' },
    // numeric property
    rowHeight: 50,
    // boolean property
    rowDragManaged: true,
    // string property
    columnMenu: 'new',
    rowNumbers: { suppressCellSelectionIntegration: true },
    // function property
    postSort: rowNodes => {
        // here we put Ireland rows on top while preserving the sort order  
        let nextInsertPos = 0;
        for (let i = 0; i < rowNodes.length; i++) {
            const country = rowNodes[i].data.country;      
            if (country === 'Ireland') {        
                rowNodes.splice(nextInsertPos, 0, rowNodes.splice(i, 1)[0]);
                nextInsertPos++;
            }
        }
    },
    // getDataPath should use useCallback
    getDataPath: (data) => data.path
}`
        );
    });

    describe('given function declaration', () => {
        runSnippetFrameworkTests(
            `// some value handler
const myValueFormatter = params => {
    return '(' + params.value + ')';
}`
        );
    });

    describe('given api statements', () => {
        runSnippetFrameworkTests(
            `// save the columns state
const savedState = api.getColumnState();

// restore the column state
api.applyColumnState({ state: savedState });

// get the row node with ID 55
const rowNode = api.getRowNode('55');`
        );
    });

    describe('given api statements with type arguments', () => {
        runSnippetFrameworkTests(
            `// get filter handler
const countryFilterHandler = api.getColumnFilterHandler<SetFilterHandler>('country');`
        );
    });

    describe('given column definitions with functions', () => {
        runSnippetFrameworkTests(
            `const gridOptions = {
    columnDefs: [
        {
            field: 'age',
            // simple number comparator
            comparator: (valueA, valueB, nodeA, nodeB, isDescending) => valueA - valueB
        },
        {
            field: 'name',
            // simple string comparator
            comparator: (valueA, valueB, nodeA, nodeB, isDescending) => {
                if (valueA == valueB) return 0;
                return (valueA > valueB) ? 1 : -1;
            }
        }
    ]    
}`
        );
    });

    describe('given complex column definition with array property', () => {
        runSnippetFrameworkTests(
            `const gridOptions = {
    columnDefs: [
        {
            filterType: 'multi',
            filterModels: [
                null,
                { filterType: 'set', values: ['A', 'B', 'C'] }
            ]
        }
    ]
}`
        );
    });

    describe('given const with new expression', () => {
        runSnippetFrameworkTests(
            `const formulaStore = new Map();
const formulaKey = (rowId, colId) => \`\${rowId}-\${colId}\`;

const gridOptions = {
    columnDefs: [
        { field: 'sales' },
        { field: 'tax', allowFormula: true },
    ],
    formulaDataSource: {
        getFormula: ({ column, rowNode }) => formulaStore.get(formulaKey(rowNode.id, column.getColId())),
        setFormula: ({ column, rowNode, formula }) => {
            const key = formulaKey(rowNode.id, column.getColId());
            if (formula === undefined) {
                formulaStore.delete(key);
            } else {
                formulaStore.set(key, formula);
            }
        },
    },
}`
        );
    });

    describe('given useMemo and useCallback properties with JS literals does not add useMemo or useCallback', () => {
        runSnippetFrameworkTests(`const gridOptions = {
            popupParent: -Infinity,
            cellSelection: 'xxx',
            rowSelection: "X",
            sideBar: undefined,
            statusBar: NaN,
            autoSizeStrategy: true,
            rowNumbers: false,
            getDataPath: null
        }`);
    });

    describe('given scalar properties with comments, quoted strings and identifiers', () => {
        runSnippetFrameworkTests(`const gridOptions = {
    // set a fixed row height
    rowHeight: 40,
    overlayLoadingTemplate: '<span class="loading">Loading</span>',
    groupDefaultExpanded: -1,
    quickFilterText: '&lt;',
    rowClass: 'first\\nsecond',
    theme: myTheme,
};`);
    });

    describe('given string scalars in either quote style', () => {
        runSnippetFrameworkTests(`const gridOptions = {
    doubleQuoted: "416d1177",
    singleQuoted: '416d1177',
    emptyString: "",
    apostrophe: "it's",
    quoteInSingle: 'a"b',
    quoteInDouble: "a\\"b",
    quoteEscaped: 'a\\u0022b',
    ampersand: "&lt;",
    ampersandEscaped: '\\x26lt;',
    bracesInDouble: "a{b}",
    bracesInSingle: 'a{b}',
    bracesWithApostrophe: "it's {a}",
    bracesWithBackslash: "c:\\\\{a}",
    newlineInDouble: "a\\nb",
};`);
    });

    describe('given event handlers', () => {
        runSnippetFrameworkTests(`const gridOptions = {
    onGridReady: (params) => {},
    onCalculatedColumnChanged: (event) => {},
    rowData: myData,
};`);
    });

    describe('given import statements', () => {
        runSnippetFrameworkTests(`import { themeOpal } from 'ag-grid-community';

const gridOptions = {
    theme: themeOpal,
    loadThemeGoogleFonts: true,
};`);
    });
});
