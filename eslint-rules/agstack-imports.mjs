import path from 'node:path';
import ts from 'typescript';

const ALLOWED_PACKAGES = new Set(['ag-stack', 'ag-stack/core']);
const COMMUNITY = 'ag-grid-community';
const AG_WIDGETS_DIR = '/ag-grid-community/src/agWidgets/';
const AG_STACK_DIR = '/src/agStack/';

const normalise = (fileName) => fileName.replace(/\\/g, '/');

/**
 * Restricts agStack to importing from ag-stack, ag-stack/core, other agStack files and the agWidgets code in
 * ag-grid-community, so it can be used without the grid.
 */
export default {
    meta: {
        type: 'problem',
        schema: [],
        messages: {
            source: "agStack may only import from ag-stack, ag-stack/core, other agStack files and agWidgets code in ag-grid-community, not '{{source}}'.",
            namedOnly: 'Import agWidgets code from ag-grid-community by name, so each import can be checked.',
            notAgWidgets:
                "'{{name}}' is declared in {{declaredIn}}, not in ag-grid-community agWidgets. Import it from ag-stack, or move it into ag-stack or agWidgets.",
        },
    },
    create(context) {
        const services = context.sourceCode.parserServices;
        if (!services?.program || !services.esTreeNodeToTSNodeMap) {
            throw new Error('ag/agstack-imports needs type information: set parserOptions.project.');
        }
        const checker = services.program.getTypeChecker();
        const fileName = normalise(context.filename);
        const agStackIndex = fileName.lastIndexOf(AG_STACK_DIR);
        if (agStackIndex === -1) {
            return {};
        }
        const agStackRoot = fileName.slice(0, agStackIndex + AG_STACK_DIR.length);

        function isInsideAgStack(source) {
            const resolved = normalise(path.resolve(path.dirname(fileName), source));
            return resolved.startsWith(agStackRoot);
        }

        function declarationFiles(nameNode) {
            let symbol = checker.getSymbolAtLocation(services.esTreeNodeToTSNodeMap.get(nameNode));
            if (symbol && symbol.flags & ts.SymbolFlags.Alias) {
                symbol = checker.getAliasedSymbol(symbol);
            }
            return (symbol?.declarations ?? []).map((d) => normalise(d.getSourceFile().fileName));
        }

        function checkCommunitySpecifier(specifier, nameNode) {
            const files = declarationFiles(nameNode);
            if (files.length && files.every((file) => file.includes(AG_WIDGETS_DIR))) {
                return;
            }
            const outside = files.find((file) => !file.includes(AG_WIDGETS_DIR));
            context.report({
                node: specifier,
                messageId: 'notAgWidgets',
                data: {
                    name: nameNode.name ?? nameNode.value,
                    declaredIn: outside ? path.relative(process.cwd(), outside) : 'an unresolved location',
                },
            });
        }

        function check(node, specifiers, nameOf) {
            const sourceNode = node.source;
            if (sourceNode?.type !== 'Literal' || typeof sourceNode.value !== 'string') {
                if (sourceNode) {
                    context.report({ node: sourceNode, messageId: 'source', data: { source: '<dynamic>' } });
                }
                return;
            }
            const source = sourceNode.value;
            if (ALLOWED_PACKAGES.has(source) || (source.startsWith('.') && isInsideAgStack(source))) {
                return;
            }
            if (source !== COMMUNITY) {
                context.report({ node: sourceNode, messageId: 'source', data: { source } });
                return;
            }
            const named = specifiers?.filter((s) => nameOf(s));
            if (!named?.length || named.length !== specifiers.length) {
                context.report({ node: sourceNode, messageId: 'namedOnly' });
                return;
            }
            for (const specifier of named) {
                checkCommunitySpecifier(specifier, nameOf(specifier));
            }
        }

        return {
            ImportDeclaration(node) {
                check(node, node.specifiers, (s) => (s.type === 'ImportSpecifier' ? s.local : null));
            },
            ExportNamedDeclaration(node) {
                if (node.source) {
                    check(node, node.specifiers, (s) => s.local);
                }
            },
            ExportAllDeclaration(node) {
                check(node, null, () => null);
            },
            ImportExpression(node) {
                check(node, null, () => null);
            },
        };
    },
};
