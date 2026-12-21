import type { InternalFramework } from '@ag-grid-types';
import ts from 'typescript';

/** What an example's main file uses, as the file names them */
export interface ExampleUsage {
    /** AG packages the file imports, in import order */
    packages: string[];
    /** The framework grid component, or `createGrid` for JavaScript */
    component: string;
    /** The modules the file registers, in the order it registers them */
    modules: string[];
}

/** A whole AG package, not a stylesheet or other file inside one */
const AG_PACKAGE_REGEX = /^ag-(grid|charts)-[a-z0-9-]+$/;
const MODULE_NAME_REGEX = /.Module$/;

const GRID_COMPONENTS: Record<InternalFramework, string> = {
    vanilla: 'createGrid',
    typescript: 'createGrid',
    reactFunctional: 'AgGridReact',
    reactFunctionalTs: 'AgGridReact',
    angular: 'AgGridAngular',
    vue3: 'AgGridVue',
};

interface AgImport {
    importedName: string;
    isTypeOnly: boolean;
}

/** Thrown while reading a module list the reader cannot follow, such as a spread or a variable */
class UnreadableModules extends Error {}

/**
 * Work out the AG packages, grid component and modules an example's main file uses. Returns
 * `undefined` unless all three can be read in full, as a partial answer would misdescribe the example.
 */
export function getExampleUsage({
    code,
    fileName,
    internalFramework,
}: {
    code: string;
    fileName: string;
    internalFramework: InternalFramework;
}): ExampleUsage | undefined {
    const scriptKind = /\.[jt]sx$/.test(fileName) ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
    const sourceFile = ts.createSourceFile(fileName, code, ts.ScriptTarget.Latest, true, scriptKind);

    const packages: string[] = [];
    const agImports = new Map<string, AgImport>();
    for (const statement of sourceFile.statements) {
        if (!ts.isImportDeclaration(statement) || !ts.isStringLiteral(statement.moduleSpecifier)) {
            continue;
        }
        const packageName = statement.moduleSpecifier.text;
        if (!AG_PACKAGE_REGEX.test(packageName) || statement.importClause?.isTypeOnly) {
            continue;
        }
        if (!packages.includes(packageName)) {
            packages.push(packageName);
        }
        const namedBindings = statement.importClause?.namedBindings;
        if (namedBindings && ts.isNamedImports(namedBindings)) {
            for (const element of namedBindings.elements) {
                agImports.set(element.name.text, {
                    importedName: (element.propertyName ?? element.name).text,
                    isTypeOnly: element.isTypeOnly,
                });
            }
        }
    }

    // From whichever AG package the example imports it: `ag-grid-enterprise` re-exports `createGrid`
    const component = GRID_COMPONENTS[internalFramework];
    const componentImport = agImports.get(component);
    if (componentImport?.importedName !== component || componentImport.isTypeOnly) {
        return undefined;
    }

    let modules: string[];
    try {
        modules = readModuleLists(sourceFile, agImports);
    } catch (error) {
        if (error instanceof UnreadableModules) {
            return undefined;
        }
        throw error;
    }

    const registered = new Set(modules.flatMap((module) => module.match(/\w+/g) ?? []));
    const missed = Array.from(agImports).some(
        ([localName, { importedName, isTypeOnly }]) =>
            !isTypeOnly && MODULE_NAME_REGEX.test(importedName) && !registered.has(localName)
    );
    if (modules.length === 0 || missed) {
        return undefined;
    }

    return { packages, component, modules };
}

function readModuleLists(sourceFile: ts.SourceFile, agImports: Map<string, AgImport>): string[] {
    const modules: string[] = [];
    const addList = (list: ts.Expression | undefined) => {
        if (!list || !ts.isArrayLiteralExpression(list)) {
            throw new UnreadableModules();
        }
        for (const element of list.elements) {
            const module = readModule(element, agImports);
            if (!modules.includes(module)) {
                modules.push(module);
            }
        }
    };

    const visit = (node: ts.Node) => {
        if (isRegisterModulesCall(node)) {
            addList(node.arguments[0]);
        } else if (
            (ts.isVariableDeclaration(node) || ts.isPropertyAssignment(node) || ts.isPropertyDeclaration(node)) &&
            isNamed(node.name, 'modules')
        ) {
            addList(node.initializer);
        } else if (ts.isJsxAttribute(node) && isNamed(node.name, 'modules')) {
            const initializer = node.initializer;
            const expression = initializer && ts.isJsxExpression(initializer) ? initializer.expression : undefined;
            // `modules={modules}` passes the `modules` variable, which is read where it is declared
            if (!expression || !ts.isIdentifier(expression) || expression.text !== 'modules') {
                addList(expression);
            }
        }
        ts.forEachChild(node, visit);
    };
    visit(sourceFile);

    return modules;
}

function isRegisterModulesCall(node: ts.Node): node is ts.CallExpression {
    return (
        ts.isCallExpression(node) &&
        ts.isPropertyAccessExpression(node.expression) &&
        node.expression.name.text === 'registerModules'
    );
}

function isNamed(name: ts.Node, text: string): boolean {
    return (ts.isIdentifier(name) || ts.isStringLiteral(name)) && name.text === text;
}

/** A module as the example writes it: `CellStyleModule`, or `IntegratedChartsModule.with(AgChartsEnterpriseModule)` */
function readModule(element: ts.Expression, agImports: Map<string, AgImport>): string {
    const readImported = (expression: ts.Expression) => {
        if (!ts.isIdentifier(expression) || !agImports.has(expression.text)) {
            throw new UnreadableModules();
        }
        return expression.text;
    };

    if (ts.isCallExpression(element)) {
        const callee = element.expression;
        if (!ts.isPropertyAccessExpression(callee) || callee.name.text !== 'with') {
            throw new UnreadableModules();
        }
        return `${readImported(callee.expression)}.with(${element.arguments.map(readImported).join(', ')})`;
    }
    return readImported(element);
}

/** The usage as one line of text, e.g. `Uses: ag-grid-community · createGrid · ClientSideRowModelModule` */
export function formatExampleUsage(
    { packages, component, modules }: ExampleUsage,
    formatName: (name: string) => string = (name) => name
): string {
    const list = (names: string[]) => names.map(formatName).join(', ');
    return `Uses: ${list(packages)} · ${formatName(component)} · ${list(modules)}`;
}

/**
 * The usage line each example on a page shows, keyed by example name. Each example shows its own,
 * except that when every example uses the same things only the first shows it. An example whose
 * usage could not be read shows nothing.
 */
export function getUsagesToShow(
    examples: { name: string; usage: ExampleUsage | undefined }[]
): Map<string, ExampleUsage> {
    const lines = examples.map(({ usage }) => usage && formatExampleUsage(usage));
    const allSame = lines.every((line) => line !== undefined && line === lines[0]);
    const shown = allSame ? examples.slice(0, 1) : examples;

    const usages = new Map<string, ExampleUsage>();
    for (const { name, usage } of shown) {
        if (usage && !usages.has(name)) {
            usages.set(name, usage);
        }
    }
    return usages;
}
