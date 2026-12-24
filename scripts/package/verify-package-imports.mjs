// Checks that an extracted package imports only what its package.json declares, and that it imports
// (rather than inlines) every workspace package its source depends on at runtime.
// Usage: verify-package-imports.mjs --entry <source entry>... -- <extracted package dir>
import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';

const JS_EXTENSIONS = ['.js', '.mjs', '.cjs'];
const DECLARATION_FILE = /\.d\.[cm]?ts$/;
const SOURCE_EXTENSIONS = ['.ts', '.tsx', '.vue'];
const AMD_PSEUDO_DEPENDENCIES = new Set(['require', 'exports', 'module']);

const { packageDir, sourceEntries } = parseArgs(process.argv.slice(2));
const packageJson = readJson(path.join(packageDir, 'package.json'));
const { name } = packageJson;
const declared = new Set(
    ['dependencies', 'peerDependencies', 'optionalDependencies'].flatMap((field) =>
        Object.keys(packageJson[field] ?? {})
    )
);

const errors = [];

const jsEntries = collectJsEntries(packageJson);
if (jsEntries.length === 0) {
    fail(`[${name}] has no JavaScript entry points in main, module or exports`);
}
const importsByEntry = new Map(jsEntries.map((entry) => [entry, collectJsImports(path.join(packageDir, entry))]));
const declarationImports = collectDeclarationImports(packageDir);

const undeclaredImporters = new Map();
const importsToCheck = [
    ...[...importsByEntry].map(([file, specifiers]) => [file, specifiers, isDeclaredForRuntime]),
    ...declarationImports.map(([file, specifiers]) => [file, specifiers, isDeclaredForTypes]),
];
for (const [file, specifiers, isDeclared] of importsToCheck) {
    for (const specifier of specifiers) {
        const packageName = toPackageName(specifier);
        if (packageName !== name && !isDeclared(packageName)) {
            undeclaredImporters.set(packageName, [...(undeclaredImporters.get(packageName) ?? []), file]);
        }
    }
}
for (const [packageName, files] of undeclaredImporters) {
    const importers =
        files.length > 3 ? `${files.slice(0, 3).join(', ')} and ${files.length - 3} more` : files.join(', ');
    errors.push(`'${packageName}' is imported but not declared in package.json: ${importers}`);
}

for (const workspacePackage of collectSourceWorkspaceImports(sourceEntries)) {
    for (const [entry, specifiers] of importsByEntry) {
        if (![...specifiers].some((specifier) => toPackageName(specifier) === workspacePackage)) {
            errors.push(`${entry} inlines workspace package '${workspacePackage}' instead of importing it`);
        }
    }
}

if (errors.length > 0) {
    fail(errors.map((error) => `[${name}] ${error}`).join('\n'));
}
const allImports = new Set([...importsByEntry.values()].flatMap((specifiers) => [...specifiers].map(toPackageName)));
console.log(`[${name}] imports only declared packages: ${[...allImports].sort().join(', ') || '(none)'}`);

function parseArgs(args) {
    const usage = 'usage: verify-package-imports.mjs --entry <source entry>... -- <extracted package dir>';
    const separator = args.indexOf('--');
    const [dir] = separator === -1 ? [] : args.slice(separator + 1);
    const options = separator === -1 ? [] : args.slice(0, separator);
    const entries = [];
    for (let i = 0; i < options.length; i += 2) {
        if (options[i] !== '--entry' || !options[i + 1]) {
            fail(usage);
        }
        entries.push(options[i + 1]);
    }
    if (!dir || entries.length === 0) {
        fail(usage);
    }
    return { packageDir: dir, sourceEntries: entries };
}

function collectJsEntries({ main, module, exports }) {
    const targets = [main, module];
    const visit = (value, condition) => {
        if (typeof value === 'string') {
            if (condition !== 'types') {
                targets.push(value);
            }
        } else if (value && typeof value === 'object') {
            for (const [key, child] of Object.entries(value)) {
                visit(child, key);
            }
        }
    };
    visit(exports);
    const entries = targets
        .filter((target) => typeof target === 'string' && JS_EXTENSIONS.includes(path.extname(target)))
        .flatMap(expandSubpathPattern);
    return [...new Set(entries)];
}

function expandSubpathPattern(target) {
    const normalised = path.posix.normalize(target);
    if (!normalised.includes('*')) {
        return [normalised];
    }
    const [prefix, suffix] = normalised.split('*');
    const dir = prefix.slice(0, prefix.lastIndexOf('/') + 1) || '.';
    const matches = fs
        .readdirSync(path.join(packageDir, dir))
        .map((file) => path.posix.join(dir, file))
        .filter(
            (file) => file.startsWith(prefix) && file.endsWith(suffix) && file.length > prefix.length + suffix.length
        );
    if (matches.length === 0) {
        fail(`[${name}] export pattern ${target} matches no files`);
    }
    return matches;
}

function collectJsImports(entryFile) {
    const specifiers = new Set();
    const visited = new Set();
    const pending = [entryFile];
    while (pending.length > 0) {
        const file = pending.pop();
        if (visited.has(file)) {
            continue;
        }
        visited.add(file);
        const { importedFiles } = ts.preProcessFile(fs.readFileSync(file, 'utf8'), true, true);
        for (const { fileName } of importedFiles) {
            if (isRelative(fileName)) {
                pending.push(path.resolve(path.dirname(file), fileName));
            } else if (!AMD_PSEUDO_DEPENDENCIES.has(fileName)) {
                specifiers.add(fileName);
            }
        }
    }
    return specifiers;
}

function collectDeclarationImports(dir) {
    const result = [];
    for (const file of fs.readdirSync(dir, { recursive: true })) {
        if (!DECLARATION_FILE.test(file) || file.split(path.sep).includes('node_modules')) {
            continue;
        }
        const info = ts.preProcessFile(fs.readFileSync(path.join(dir, file), 'utf8'), true, true);
        const specifiers = [
            ...info.importedFiles.map(({ fileName }) => fileName).filter((fileName) => !isRelative(fileName)),
            ...info.typeReferenceDirectives.map(({ fileName }) => fileName),
        ];
        if (specifiers.length > 0) {
            result.push([file, new Set(specifiers)]);
        }
    }
    return result;
}

function collectSourceWorkspaceImports(entries) {
    const workspacePackages = readWorkspacePackageNames();
    const found = new Set();
    const visited = new Set();
    const pending = entries.map((entry) => path.resolve(entry));
    for (const entry of pending) {
        if (!fs.existsSync(entry)) {
            fail(`--entry ${entry} does not exist`);
        }
    }
    while (pending.length > 0) {
        const file = pending.pop();
        if (visited.has(file)) {
            continue;
        }
        visited.add(file);
        for (const specifier of collectSourceValueImports(file)) {
            if (isRelative(specifier)) {
                const resolved = resolveSourceFile(path.resolve(path.dirname(file), specifier));
                if (resolved) {
                    pending.push(resolved);
                } else if (!isAsset(specifier)) {
                    fail(`cannot resolve '${specifier}' imported by ${file}`);
                }
            } else {
                const packageName = toPackageName(specifier);
                if (packageName !== name && workspacePackages.has(packageName)) {
                    found.add(packageName);
                }
            }
        }
    }
    return found;
}

function collectSourceValueImports(file) {
    let text = fs.readFileSync(file, 'utf8');
    if (file.endsWith('.vue')) {
        text = /<script\b[^>]*>([\s\S]*?)<\/script>/.exec(text)?.[1] ?? '';
    }
    const sourceFile = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, false, ts.ScriptKind.TSX);
    const specifiers = [];
    const visit = (node) => {
        if (ts.isImportDeclaration(node) && !isTypeOnlyImport(node.importClause)) {
            specifiers.push(node.moduleSpecifier.text);
        } else if (ts.isExportDeclaration(node) && node.moduleSpecifier && !isTypeOnlyExport(node)) {
            specifiers.push(node.moduleSpecifier.text);
        } else if (
            ts.isCallExpression(node) &&
            node.expression.kind === ts.SyntaxKind.ImportKeyword &&
            node.arguments.length > 0 &&
            ts.isStringLiteralLike(node.arguments[0])
        ) {
            specifiers.push(node.arguments[0].text);
        }
        ts.forEachChild(node, visit);
    };
    visit(sourceFile);
    return specifiers;
}

function isTypeOnlyImport(clause) {
    if (!clause) {
        return false;
    }
    const bindings = clause.namedBindings;
    return (
        clause.isTypeOnly ||
        (!clause.name && bindings !== undefined && ts.isNamedImports(bindings) && allTypeOnly(bindings.elements))
    );
}

function isTypeOnlyExport({ isTypeOnly, exportClause }) {
    return (
        isTypeOnly ||
        (exportClause !== undefined && ts.isNamedExports(exportClause) && allTypeOnly(exportClause.elements))
    );
}

function allTypeOnly(elements) {
    return elements.length > 0 && elements.every((element) => element.isTypeOnly);
}

function resolveSourceFile(base) {
    const withoutJsExtension = base.replace(/\.[cm]?js$/, '');
    const candidates = [
        base,
        ...SOURCE_EXTENSIONS.map((extension) => withoutJsExtension + extension),
        ...SOURCE_EXTENSIONS.map((extension) => path.join(base, 'index' + extension)),
    ];
    return candidates.find(
        (candidate) =>
            SOURCE_EXTENSIONS.includes(path.extname(candidate)) &&
            fs.statSync(candidate, { throwIfNoEntry: false })?.isFile()
    );
}

function readWorkspacePackageNames() {
    const root = process.cwd();
    const names = new Set();
    const { workspaces } = readJson(path.join(root, 'package.json'));
    for (const workspace of Array.isArray(workspaces) ? workspaces : (workspaces?.packages ?? [])) {
        const manifest = path.join(root, workspace, 'package.json');
        if (fs.existsSync(manifest)) {
            names.add(readJson(manifest).name);
        }
    }
    if (names.size === 0) {
        fail('no workspace packages found; run from the repository root');
    }
    return names;
}

function isDeclaredForRuntime(packageName) {
    return declared.has(packageName);
}

// A declaration import is also satisfied by the package's DefinitelyTyped types.
function isDeclaredForTypes(packageName) {
    return isDeclaredForRuntime(packageName) || declared.has(`@types/${packageName.replace(/^@(.*)\//, '$1__')}`);
}

function isAsset(specifier) {
    const extension = path.extname(specifier);
    return extension !== '' && !JS_EXTENSIONS.includes(extension) && !SOURCE_EXTENSIONS.includes(extension);
}

function isRelative(specifier) {
    return specifier.startsWith('.') || specifier.startsWith('/');
}

function toPackageName(specifier) {
    const parts = specifier.split('/');
    return specifier.startsWith('@') ? parts.slice(0, 2).join('/') : parts[0];
}

function readJson(file) {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
}

function fail(message) {
    console.error(message);
    process.exit(1);
}
