// @vitest-environment node
import * as fs from 'fs';
import { posix as path } from 'path';
import * as ts from 'typescript';

interface ExportOrigin {
    exportedName: string;
    declaredName: string;
    file: string;
}

// use forward slashes on every platform to match TypeScript and the virtual module fixtures.
const EXCEL_EXPORT = __dirname.replaceAll('\\', '/');
const GRID_ADAPTER_TYPES = path.join(EXCEL_EXPORT, 'grid-adapter/gridAdapterTypes');
const COMMUNITY = path.join(EXCEL_EXPORT, '../../../ag-grid-community/src');
const ENTERPRISE = path.join(EXCEL_EXPORT, '..');
const PUBLIC_TYPES = path.join(COMMUNITY, 'interfaces/iExcelCreator.ts');
const COMPATIBILITY_TYPES = path.join(COMMUNITY, 'interfaces/excelExportCompatibility.ts');
const XML_TYPES = path.join(COMMUNITY, 'interfaces/iXmlFactory.ts');
const PUBLIC_NAMES = [
    'ColumnWidthCallbackParams',
    'ExcelAlignment',
    'ExcelBorder',
    'ExcelBorders',
    'ExcelCell',
    'ExcelCustomMetadata',
    'ExcelCustomMetadataValue',
    'ExcelData',
    'ExcelDataType',
    'ExcelExportMultipleSheetParams',
    'ExcelExportParams',
    'ExcelFactoryMode',
    'ExcelFont',
    'ExcelFreezeColumnsGetter',
    'ExcelFreezeColumnsGetterParams',
    'ExcelFreezeRowsGetter',
    'ExcelFreezeRowsGetterParams',
    'ExcelHeaderFooter',
    'ExcelHeaderFooterConfig',
    'ExcelHeaderFooterContent',
    'ExcelHeaderFooterImage',
    'ExcelImage',
    'ExcelImagePosition',
    'ExcelInterior',
    'ExcelNote',
    'ExcelNumberFormat',
    'ExcelOOXMLDataType',
    'ExcelProtection',
    'ExcelRow',
    'ExcelSheetMargin',
    'ExcelSheetNameGetter',
    'ExcelSheetNameGetterParams',
    'ExcelSheetPageSetup',
    'ExcelSheetProtection',
    'ExcelStyle',
    'ExcelTableConfig',
    'ExcelPivotTableConfig',
    'ExcelWorksheetConfigParams',
    'IExcelCreator',
    'ProcessNoteForExportParams',
    'RowHeightCallbackParams',
];
const COMPATIBILITY_NAMES = [
    'ExcelColumn',
    'ExcelContentType',
    'ExcelOOXMLTemplate',
    'ExcelRelationship',
    'ExcelTable',
    'ExcelWorksheet',
];
const XML_NAMES = ['HeaderElement', 'PrefixedXmlAttributes', 'XmlAttributes', 'XmlElement'];

function productionFiles(directory: string): string[] {
    return fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
        const file = path.join(directory, entry.name);
        if (entry.isDirectory()) {
            return productionFiles(file);
        }
        return /\.ts$/.test(file) && !/\.(test|spec)\.ts$/.test(file) ? [file] : [];
    });
}

function sourceFile(file: string, text: string): ts.SourceFile {
    return ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
}

function duplicateDeclarations(sources: ts.SourceFile[]): string[] {
    const declarations = new Map<string, string[]>();
    for (const source of sources) {
        const visit = (node: ts.Node): void => {
            if (
                (ts.isInterfaceDeclaration(node) ||
                    ts.isTypeAliasDeclaration(node) ||
                    ts.isClassDeclaration(node) ||
                    ts.isEnumDeclaration(node)) &&
                node.name
            ) {
                const name = node.name.text;
                const locations = declarations.get(name) ?? [];
                locations.push(`${source.fileName}:${source.getLineAndCharacterOfPosition(node.getStart()).line + 1}`);
                declarations.set(name, locations);
            }
            ts.forEachChild(node, visit);
        };
        visit(source);
    }
    return [...declarations]
        .filter(([, locations]) => locations.length > 1)
        .map(([name, locations]) => `${name}: ${locations.join(', ')}`)
        .sort();
}

// only load export edges (including imported bindings subsequently re-exported).
// no libraries, implementation dependencies or semantic diagnostics are needed.
function exportGraph(
    roots: string[],
    read: (file: string) => string | undefined,
    aliases: Record<string, string> = {}
): (root: string) => ExportOrigin[] {
    const sources = new Map<string, ts.SourceFile>();
    const contents = new Map<string, string | undefined>();
    const readOnce = (file: string): string | undefined => {
        if (!contents.has(file)) {
            contents.set(file, read(file));
        }
        return contents.get(file);
    };
    const candidates = (file: string, specifier: string): string[] => {
        const base = specifier.startsWith('.') ? path.join(path.dirname(file), specifier) : aliases[specifier];
        return base ? [base, `${base}.ts`, path.join(base, 'index.ts')] : [];
    };
    const load = (file: string): void => {
        if (sources.has(file)) {
            return;
        }
        const text = readOnce(file);
        if (text === undefined) {
            throw new Error(`Missing export source: ${file}`);
        }
        const source = sourceFile(file, text);
        sources.set(file, source);
        const localExports = new Set<string>();
        const dependencies = new Set<string>();
        for (const statement of source.statements) {
            if (ts.isExportDeclaration(statement)) {
                if (statement.moduleSpecifier && ts.isStringLiteral(statement.moduleSpecifier)) {
                    dependencies.add(statement.moduleSpecifier.text);
                } else if (statement.exportClause && ts.isNamedExports(statement.exportClause)) {
                    for (const element of statement.exportClause.elements) {
                        localExports.add((element.propertyName ?? element.name).text);
                    }
                }
            } else if (ts.isExportAssignment(statement) && ts.isIdentifier(statement.expression)) {
                localExports.add(statement.expression.text);
            }
        }
        for (const statement of source.statements) {
            if (!ts.isImportDeclaration(statement) || !ts.isStringLiteral(statement.moduleSpecifier)) {
                continue;
            }
            const clause = statement.importClause;
            const bindings = clause?.namedBindings;
            const names: string[] = [];
            if (bindings) {
                if (ts.isNamedImports(bindings)) {
                    names.push(...bindings.elements.map((element) => element.name.text));
                } else {
                    names.push(bindings.name.text);
                }
            }
            if (clause?.name) {
                names.push(clause.name.text);
            }
            if (names.some((name) => localExports.has(name))) {
                dependencies.add(statement.moduleSpecifier.text);
            }
        }
        for (const specifier of dependencies) {
            const dependency = candidates(file, specifier).find((candidate) => readOnce(candidate) !== undefined);
            if (!dependency) {
                throw new Error(`Cannot resolve export '${specifier}' from ${file}`);
            }
            load(dependency);
        }
    };
    for (const root of roots) {
        load(root);
    }
    const options: ts.CompilerOptions = { noLib: true, noResolve: true, target: ts.ScriptTarget.Latest };
    const host = ts.createCompilerHost(options);
    host.getSourceFile = (file) => sources.get(file);
    host.fileExists = (file) => sources.has(file);
    host.readFile = (file) => sources.get(file)?.text;
    host.resolveModuleNames = (names, containingFile) =>
        names.map((name) => {
            const file = candidates(containingFile, name).find((candidate) => sources.has(candidate));
            return file ? { resolvedFileName: file, extension: ts.Extension.Ts } : undefined;
        });
    const program = ts.createProgram([...sources.keys()], options, host);
    const checker = program.getTypeChecker();
    return (root) => {
        const result: ExportOrigin[] = [];
        const visit = (symbol: ts.Symbol, exportedName: string, ancestors: Set<ts.Symbol>): void => {
            if (symbol.flags & ts.SymbolFlags.Alias) {
                symbol = checker.getAliasedSymbol(symbol);
            }
            if (ancestors.has(symbol)) {
                return;
            }
            const declarations = symbol.getDeclarations();
            if (!declarations?.length) {
                throw new Error(`Unresolved export: ${root} -> ${exportedName}`);
            }
            for (const declaration of declarations) {
                if (!ts.isSourceFile(declaration)) {
                    result.push({
                        exportedName,
                        declaredName: symbol.name,
                        file: declaration.getSourceFile().fileName,
                    });
                }
            }
            if (symbol.flags & ts.SymbolFlags.Module) {
                for (const member of checker.getExportsOfModule(symbol)) {
                    visit(member, `${exportedName}.${member.name}`, new Set([...ancestors, symbol]));
                }
            }
        };
        const module = checker.getSymbolAtLocation(sources.get(root)!);
        if (!module) {
            throw new Error(`Not an export module: ${root}`);
        }
        for (const symbol of checker.getExportsOfModule(module)) {
            visit(symbol, symbol.name, new Set());
        }
        return result;
    };
}

function privateExports(exports: ExportOrigin[], directory: string, allowed: ExportOrigin[] = []): ExportOrigin[] {
    return exports.filter(
        (origin) =>
            origin.file.startsWith(`${directory}${path.sep}`) &&
            !allowed.some(
                (entry) =>
                    entry.file === origin.file &&
                    entry.declaredName === origin.declaredName &&
                    entry.exportedName === origin.exportedName
            )
    );
}

describe('Excel type boundaries', () => {
    // parse the exporter sources once for the declaration and import checks.
    const exporterSources = productionFiles(EXCEL_EXPORT).map((file) =>
        sourceFile(file, fs.readFileSync(file, 'utf8'))
    );

    it('keeps public and private declaration names unique, including unexported declarations', () => {
        const contracts = [PUBLIC_TYPES, COMPATIBILITY_TYPES, XML_TYPES].map((file) =>
            sourceFile(file, fs.readFileSync(file, 'utf8'))
        );
        expect(duplicateDeclarations([...exporterSources, ...contracts])).toEqual([]);
    });

    it('keeps gridAdapterTypes.ts limited to interfaces and type aliases', () => {
        const contracts = exporterSources.find((source) => source.fileName === GRID_ADAPTER_TYPES + '.ts')!;
        const unexpected = contracts.statements.filter(
            (statement) => !ts.isInterfaceDeclaration(statement) && !ts.isTypeAliasDeclaration(statement)
        );
        expect(unexpected.map((statement) => statement.getText())).toEqual([]);
    });

    it('keeps the core headless and worksheet preparation independent of workbook ownership', () => {
        const core = path.join(EXCEL_EXPORT, 'core') + '/';
        const grid = path.join(EXCEL_EXPORT, 'grid-adapter');
        const adapters = path.join(grid, 'adapters') + '/';
        const sessions = path.join(grid, 'sessions') + '/';
        const sharedSession = sessions + 'sharedWorkbookSession';
        const violations: string[] = [];
        for (const source of exporterSources) {
            const inCore = source.fileName.startsWith(core);
            const inAdapter = source.fileName.startsWith(adapters);
            const inSession = source.fileName.startsWith(sessions);
            const inSharedSession = source.fileName === sharedSession + '.ts';
            if (!inCore && !inAdapter && !inSession) {
                continue;
            }
            const visit = (node: ts.Node): void => {
                let specifier: ts.Node | undefined;
                if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) {
                    specifier = node.moduleSpecifier;
                } else if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument)) {
                    specifier = node.argument.literal;
                } else if (ts.isExternalModuleReference(node)) {
                    specifier = node.expression;
                } else if (
                    ts.isCallExpression(node) &&
                    (node.expression.kind === ts.SyntaxKind.ImportKeyword ||
                        (ts.isIdentifier(node.expression) && node.expression.text === 'require'))
                ) {
                    specifier = node.arguments[0];
                }
                if (specifier) {
                    const name = ts.isStringLiteralLike(specifier) ? specifier.text : '';
                    const target = name.startsWith('.')
                        ? path.join(path.dirname(source.fileName), name).replace(/\.ts$/, '')
                        : '';
                    const allowed = inCore
                        ? name === 'ag-stack/core' || target.startsWith(core)
                        : name === 'ag-grid-community' ||
                          name === 'ag-stack' ||
                          name === 'ag-stack/core' ||
                          (target === GRID_ADAPTER_TYPES &&
                              ts.isImportDeclaration(node) &&
                              node.importClause?.isTypeOnly) ||
                          target.startsWith(adapters) ||
                          (target.startsWith(core) && (inSharedSession || target !== core + 'workbook')) ||
                          (inSession && target.startsWith(sessions) && target !== sharedSession);
                    if (!allowed) {
                        violations.push(source.fileName + ': ' + specifier.getText());
                    }
                }
                ts.forEachChild(node, visit);
            };
            visit(source);
        }
        expect(violations).toEqual([]);
    });

    it('does not directly import Community compatibility types by name', () => {
        const compatibilityNames = new Set([...COMPATIBILITY_NAMES, ...XML_NAMES]);
        const imports: string[] = [];
        for (const source of exporterSources) {
            for (const node of source.statements) {
                if (
                    !ts.isImportDeclaration(node) ||
                    !ts.isStringLiteral(node.moduleSpecifier) ||
                    node.moduleSpecifier.text !== 'ag-grid-community'
                ) {
                    continue;
                }
                const bindings = node.importClause?.namedBindings;
                if (bindings && ts.isNamedImports(bindings)) {
                    for (const binding of bindings.elements) {
                        const name = (binding.propertyName ?? binding.name).text;
                        if (compatibilityNames.has(name)) {
                            imports.push(`${source.fileName}: ${name}`);
                        }
                    }
                }
            }
        }
        expect(imports).toEqual([]);
    });

    it('preserves public Excel and published internal XML exports without leaking implementation symbols', () => {
        const communityRoot = path.join(COMMUNITY, 'main.ts');
        const enterpriseRoot = path.join(ENTERPRISE, 'main.ts');
        const internalRoot = path.join(COMMUNITY, 'main-internal.ts');
        const exportsOf = exportGraph(
            [communityRoot, enterpriseRoot, internalRoot],
            (file) => (fs.existsSync(file) && fs.statSync(file).isFile() ? fs.readFileSync(file, 'utf8') : undefined),
            {
                'ag-grid-community': communityRoot,
                'ag-grid-enterprise': enterpriseRoot,
                'ag-stack': path.join(COMMUNITY, '../../ag-stack/src/main.ts'),
            }
        );
        for (const root of [communityRoot, enterpriseRoot]) {
            const exports = exportsOf(root);
            for (const [file, names] of [
                [PUBLIC_TYPES, PUBLIC_NAMES],
                [COMPATIBILITY_TYPES, COMPATIBILITY_NAMES],
                [XML_TYPES, XML_NAMES],
            ] as const) {
                expect(
                    exports
                        .filter((entry) => entry.file === file)
                        .map((entry) => entry.exportedName)
                        .sort()
                ).toEqual([...names].sort());
            }
            const allowed =
                root === enterpriseRoot
                    ? [
                          {
                              exportedName: 'ExcelExportModule',
                              declaredName: 'ExcelExportModule',
                              file: path.join(EXCEL_EXPORT, 'excelExportModule.ts'),
                          },
                          {
                              exportedName: 'getMultipleSheetsAsExcel',
                              declaredName: 'getMultipleSheetsAsExcel',
                              file: path.join(EXCEL_EXPORT, 'grid-adapter/excelCreator.ts'),
                          },
                          {
                              exportedName: 'exportMultipleSheetsAsExcel',
                              declaredName: 'exportMultipleSheetsAsExcel',
                              file: path.join(EXCEL_EXPORT, 'grid-adapter/excelCreator.ts'),
                          },
                      ]
                    : [];
            expect(privateExports(exports, EXCEL_EXPORT, allowed)).toEqual([]);
            for (const entry of allowed) {
                expect(exports).toContainEqual(entry);
            }
        }
        expect(
            exportsOf(internalRoot)
                .filter((entry) => entry.file === XML_TYPES)
                .map((entry) => entry.exportedName)
                .sort()
        ).toEqual([...XML_NAMES].sort());
    });

    it('detects collisions across public, private and nested declarations, not re-export aliases', () => {
        const sources = [
            sourceFile('/public.ts', 'export interface Shared {}'),
            sourceFile('/private.ts', 'type Shared = string; function example() { interface Shared {} }'),
            sourceFile('/barrel.ts', "export type { Shared } from './public';"),
        ];
        expect(duplicateDeclarations(sources)).toEqual(['Shared: /public.ts:1, /private.ts:1, /private.ts:1']);
        expect(duplicateDeclarations([sources[0], sources[2]])).toEqual([]);
    });

    it('detects renamed type and runtime leaks through transitive, star, local and namespace exports', () => {
        const files: Record<string, string> = {
            '/excelExport/private.ts':
                'export interface PrivateType {} export class Workbook {} export const runtime = 1;',
            '/first.ts':
                "export type { PrivateType as Renamed } from './excelExport/private'; export { Workbook as Anything, runtime } from './excelExport/private';",
            '/second.ts': "export * from './first';",
            '/main.ts':
                "export * from './second'; import type { PrivateType as Local } from './excelExport/private'; export type { Local as Indirect }; export * as Nested from './second';",
        };
        const exports = exportGraph(['/main.ts'], (file) => files[file])('/main.ts');
        expect(
            privateExports(exports, '/excelExport')
                .map((entry) => `${entry.exportedName}:${entry.declaredName}`)
                .sort()
        ).toEqual([
            'Anything:Workbook',
            'Indirect:PrivateType',
            'Nested.Anything:Workbook',
            'Nested.Renamed:PrivateType',
            'Nested.runtime:runtime',
            'Renamed:PrivateType',
            'runtime:runtime',
        ]);
        expect(
            privateExports(exports, '/excelExport', [
                {
                    exportedName: 'Anything',
                    declaredName: 'ExcelExportModule',
                    file: '/excelExport/private.ts',
                },
            ])
        ).toEqual(privateExports(exports, '/excelExport'));
    });

    it('reads each export source once without following implementation imports', () => {
        const files: Record<string, string> = {
            '/main.ts': "export * from './first'; export * from './second'; import { unused } from './implementation';",
            '/first.ts': "export { Workbook } from './excelExport/private';",
            '/second.ts': "export { Workbook as Renamed } from './excelExport/private';",
            '/excelExport/private.ts':
                "import type { Dependency } from './dependency'; export class Workbook { value?: Dependency; }",
        };
        const reads: string[] = [];
        const exportsOf = exportGraph(['/main.ts', '/second.ts'], (file) => {
            reads.push(file);
            return files[file];
        });

        expect(privateExports(exportsOf('/main.ts'), '/excelExport').map((entry) => entry.exportedName)).toEqual([
            'Workbook',
            'Renamed',
        ]);
        expect(exportsOf('/second.ts').map((entry) => entry.exportedName)).toEqual(['Renamed']);
        expect(reads.filter((file) => files[file] !== undefined).sort()).toEqual(Object.keys(files).sort());
        expect(new Set(reads).size).toBe(reads.length);
        expect(reads.some((file) => /implementation|dependency/.test(file))).toBe(false);
    });
});
