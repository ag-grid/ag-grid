import { kebabCase } from '@components/reference-documentation/utils/getFrameworkEventName';
import { parseModule } from 'esprima-next';

export const transform = (snippet, framework, options) => {
    const transforms = {
        javascript: () => new JavascriptTransformer(snippet, options),
        angular: () => new AngularTransformer(snippet, options),
        react: () => new ReactTransformer(snippet, options),
        vue: () => new VueTransformer(snippet, options),
    };
    return transforms[framework]().transform();
};

// The SnippetTransformer is based around the 'Template Method' design pattern
class SnippetTransformer {
    // overridden when 'options.suppressFrameworkContext = true'
    initialDepth = 0;

    // used when adding framework context
    propertiesVisited = [];
    expressions = [];

    constructor(snippet, options) {
        this.options = options;
        this.snippet = snippet;
    }

    transform() {
        let parsedSyntaxTreeResults;
        try {
            // create a syntax tree from the supplied snippet (also contains separated comments)
            parsedSyntaxTreeResults = parseModule(maskTypeAssertions(this.snippet), {
                comment: true,
                loc: true,
                range: true,
            });
        } catch (error) {
            throw new Error(
                `Snippet transformation failed (parse error).\n` +
                    `To troubleshoot paste snippet here: 'https://esprima.org/demo/parse.html'\n\n` +
                    `Snippet:\n${this.snippet}`,
                { cause: error }
            );
        }

        includeTypeAssertions(parsedSyntaxTreeResults.body, this.snippet);

        // imports are the same in every framework, so they are copied to the top of the output unchanged
        const imports = parsedSyntaxTreeResults.body
            .filter(isImportDeclaration)
            .map((node) => this.snippet.slice(node.range[0], node.range[1]));
        parsedSyntaxTreeResults.body = parsedSyntaxTreeResults.body.filter((node) => !isImportDeclaration(node));
        const importsSnippet = imports.length > 0 ? imports.join('\n') + '\n\n' : '';

        // associate comments with each node
        const tree = addCommentsToTree(parsedSyntaxTreeResults);

        let snippetBody;
        try {
            // parse syntax tree to produce main snippet body
            snippetBody = this.parse(tree, this.initialDepth);
        } catch (error) {
            throw new Error(`Snippet transformation failed.\n\nSnippet:\n${this.snippet}`, { cause: error });
        }

        // wrap snippet body with framework context
        return importsSnippet + this.addFrameworkContext(snippetBody);
    }

    // recursively walks AST and delegates actual parsing of each node type to subclasses
    parse(tree, depth) {
        if (Array.isArray(tree)) {
            return tree.map((node) => this.parse(node, depth + 1)).join('');
        } else if (isProperty(tree)) {
            return this.addComment(tree, depth) + this.parseProperty(tree, depth);
        } else if (isExprStatement(tree)) {
            return this.parseExpression(tree);
        } else if (isVarDeclarator(tree)) {
            // a TypeScript type argument parses as a comparison, so treat every non-object initialiser as a statement
            if (!isObjectExpr(tree.init)) {
                return this.parseExpression(tree, true);
            }
            return tree.init.properties.map((node) => this.parse(node, depth + 1)).join('');
        } else if (isVarDeclaration(tree)) {
            return tree.declarations.map((n) => this.parse(n, depth - 1)).join('');
        } else if (isLabelStatement(tree) || isBlockStatement(tree)) {
            throw new Error('Grid options should be wrapped inside: const gridOptions = { ... }');
        } else {
            throw new Error(`Unexpected node encountered:\n\n${JSON.stringify(tree)}`);
        }
    }

    getComment(property, depth) {
        // only add extra line between grid properties option enabled and not first property
        const extraLine = this.options.spaceBetweenProperties && this.propertiesVisited.length > 0 ? '\n' : '';
        return extraLine + (property.comment ? `\n${tab(depth)}//${property.comment}\n` : '\n');
    }
}

class JavascriptTransformer extends SnippetTransformer {
    constructor(snippet, options) {
        super(snippet, options);
        if (this.options.suppressFrameworkContext) {
            this.initialDepth--;
        }
    }

    parseProperty(property, depth) {
        // keep track of visited properties for framework context
        this.propertiesVisited.push(getName(property));

        const [start, end] = property.range;
        if (this.options.suppressFrameworkContext) {
            return decreaseIndent(`${this.snippet.slice(start, end)}`) + ',';
        }
        return `${tab(depth)}${this.snippet.slice(start, end)},`;
    }

    parseExpression(expression, variableExpression) {
        const extraLine = expression.comment && this.expressions.length > 0 ? '\n' : '';
        const comment = expression.comment ? `//${expression.comment}\n` : '';
        const exprPrefix = variableExpression ? 'const ' : '';
        const exprPostfix = variableExpression ? ';' : '';
        const [start, end] = expression.range;
        this.expressions.push(`${extraLine}${comment}${exprPrefix}${this.snippet.slice(start, end)}${exprPostfix}`);
        return '';
    }

    addFrameworkContext(result) {
        const expressionSnippet = this.expressions.length > 0 ? this.expressions.join('\n') + '\n\n' : '';
        if (this.options.suppressFrameworkContext || this.propertiesVisited.length === 0) {
            return (expressionSnippet + result).trim();
        }
        return expressionSnippet + `const gridOptions = {${result}` + `\n\n${tab(1)}// other grid options ...` + '\n}';
    }

    addComment(property, depth) {
        return this.getComment(property, depth);
    }
}

class AngularTransformer extends SnippetTransformer {
    templateProperties = [];

    parseProperty(property) {
        // keep track of visited properties for framework context
        this.propertiesVisited.push(getName(property));

        const propertyName = getName(property);

        // a literal needs no component property of its own
        if (this.isInlined(property)) {
            this.templateProperties.push(this.getTemplateProperty(propertyName, property.value));
            return '';
        }
        this.templateProperties.push(this.getBinding(propertyName, propertyName));

        const [start, end] = property.range;
        return (
            decreaseIndent(`${this.snippet.slice(start, end)}`).replace(`${propertyName}:`, `this.${propertyName} =`) +
            ';'
        );
    }

    parseExpression(expression, variableExpression) {
        const extraLine = expression.comment && this.expressions.length > 0 ? '\n' : '';
        const comment = expression.comment ? `//${expression.comment}\n` : '';
        const exprPrefix = variableExpression ? 'const ' : '';
        const exprPostfix = variableExpression ? ';' : '';
        const [start, end] = expression.range;
        this.expressions.push(
            `${extraLine}${comment}${exprPrefix}${this.snippet.slice(start, end)}${exprPostfix}`.replace(
                'api',
                'this.gridApi'
            )
        );
        return '';
    }

    addFrameworkContext(result) {
        const expressionSnippet = this.expressions.length > 0 ? '\n' + this.expressions.join('\n') + '\n' : '';
        if (this.options.suppressFrameworkContext || this.propertiesVisited.length === 0) {
            return (expressionSnippet + result).trim();
        }
        const props = this.templateProperties.map((property) => `${tab(1)}${property}`).join('\n');
        return '<ag-grid-angular\n' + props + '\n    /* other grid options ... */ />\n' + expressionSnippet + result;
    }

    addComment(property) {
        return this.isInlined(property) ? '' : this.getComment(property);
    }

    // only literals that are safe inside a template attribute, and that don't need a property to carry a comment
    isInlined(property) {
        const { value, range } = property.value;
        const content = typeof value === 'string' ? value : this.snippet.slice(range[0], range[1]);
        return (
            !this.options.suppressFrameworkContext &&
            !property.comment &&
            isLiteralExpr(property.value) &&
            !/["&]/.test(content)
        );
    }

    // a string renders as attr="value" if it can't be misread inside a template attribute, anything else as a binding
    getTemplateProperty(name, node) {
        if (typeof node.value === 'string') {
            return /[{}\r\n]/.test(node.value)
                ? this.getBinding(name, toSingleQuotedLiteral(node.value))
                : `${name}="${node.value}"`;
        }
        return this.getBinding(name, this.snippet.slice(node.range[0], node.range[1]));
    }

    getBinding(name, expression) {
        // event handlers are Outputs, e.g. onCellClicked becomes (cellClicked)="onCellClicked($event)"
        if (isEventHandlerName(name)) {
            return `(${name[2].toLowerCase()}${name.slice(3)})="${expression}($event)"`;
        }
        return `[${name}]="${expression}"`;
    }
}

class VueTransformer extends AngularTransformer {
    getBinding(name, expression) {
        // event handlers are bound with kebab-case listeners, e.g. onCellClicked becomes @cell-clicked
        if (isEventHandlerName(name)) {
            return `@${kebabCase(name.slice(2))}="${expression}"`;
        }
        return `:${name}="${expression}"`;
    }

    addFrameworkContext(result) {
        const expressionSnippet = this.expressions.length > 0 ? '\n' + this.expressions.join('\n') + '\n' : '';
        if (this.options.suppressFrameworkContext || this.propertiesVisited.length === 0) {
            return (expressionSnippet + result).trim();
        }
        const props = this.templateProperties.map((property) => `${tab(1)}${property}`).join('\n');
        return (
            '<ag-grid-vue\n' +
            props +
            '\n    /* other grid options ... */>\n' +
            '</ag-grid-vue>\n' +
            expressionSnippet +
            result
        );
    }
}

class ReactTransformer extends SnippetTransformer {
    externalisedProperties = [];
    inlineProperties = [];
    inlinePropertiesWithValues = [];

    parseProperty(property) {
        const propertyName = getName(property);
        // keep track of visited properties for framework context
        this.propertiesVisited.push(getName(property));

        // a scalar needs no variable of its own, unless the variable is needed to carry a comment
        if (isScalarExpr(property.value) && !property.comment) {
            const jsxProperty = `${propertyName}=${this.getJsxValue(property.value)}`;
            this.inlineProperties.push(jsxProperty);
            this.inlinePropertiesWithValues.push(jsxProperty);
            return '';
        }

        // only add extra line between grid properties option enabled and not first property
        const extraLine = this.options.spaceBetweenProperties && this.propertiesVisited.length > 1 ? '\n' : '';
        const comment = extraLine + (property.comment ? `//${property.comment}\n` : '');
        this.externalisedProperties.push(comment + this.extractExternalProperty(property));
        this.inlineProperties.push(`${propertyName}={${propertyName}}`);
        this.inlinePropertiesWithValues.push(`${propertyName}=${getReactValue(property)}`);

        return ''; // react grid options are gathered and added later in the framework context
    }

    getJsxValue(node) {
        // render a string as attr="value" if it doesn't contain any characters that can't safely be put inside JSX attribute strings
        if (typeof node.value === 'string' && !/["&\r\n]/.test(node.value)) {
            return `"${node.value}"`;
        }
        const [start, end] = node.range;
        return `{${this.snippet.slice(start, end)}}`;
    }

    parseExpression(expression, variableExpression) {
        const extraLine = expression.comment && this.externalisedProperties.length > 0 ? '\n' : '';
        const comment = expression.comment ? `//${expression.comment}\n` : '';
        const exprPrefix = variableExpression ? 'const ' : '';
        const exprPostfix = variableExpression ? ';' : '';
        const [start, end] = expression.range;
        this.externalisedProperties.push(
            `${extraLine}${comment}${exprPrefix}${this.snippet.slice(start, end)}${exprPostfix}`.replace(
                'api',
                'gridApi'
            )
        );
        return '';
    }

    extractExternalProperty(property) {
        const [start, end] = property.range;
        const value = `${this.snippet.slice(start, end)}`.replace(`${getName(property)}:`, '').trim();

        const propName = getName(property);
        const setterPropName = `set${capitalise(getName(property))}`;

        if (isUseStateProp(propName)) {
            return `const [${propName}, ${setterPropName}] = useState(${decreaseIndent(value)});`;
        }

        if (isUseMemoProp(propName) && !isJsLiteralValue(value)) {
            return `const ${propName} = useMemo(() => { \n\treturn ${value};\n}, []);`;
        }

        if (isUseCallbackProp(propName) && !isJsLiteralValue(value)) {
            return `const ${propName} = useCallback(${decreaseIndent(value)}, []);`;
        }

        return `const ${getName(property)} = ${decreaseIndent(value)};`;
    }

    addFrameworkContext(result) {
        const externalSnippet =
            this.externalisedProperties.length > 0 ? this.externalisedProperties.join('\n').trim() + '\n\n' : '';

        if (this.propertiesVisited.length === 0) {
            return externalSnippet.trim() || decreaseIndent(result.trim());
        }

        const inlineProperties =
            this.options.inlineReactProperties && this.inlinePropertiesWithValues.length > 0
                ? this.inlinePropertiesWithValues
                : this.inlineProperties;

        // the marker only makes sense when the snippet shows the grid component itself
        if (!this.options.suppressFrameworkContext) {
            return (
                externalSnippet +
                `<AgGridReact\n${[...inlineProperties, '/* other props ... */'].map((p) => tab(1) + p).join('\n')}\n/>`
            );
        }

        if (this.options.inlineReactProperties && this.inlinePropertiesWithValues.length > 0) {
            return externalSnippet + `<AgGridReact ${this.inlinePropertiesWithValues.join(' ')} />`;
        }

        if (this.inlineProperties.length > 1) {
            return externalSnippet + `<AgGridReact\n${tab(1)}${this.inlineProperties.join(`\n${tab(1)}`).trim()}\n/>`;
        }

        const space = this.inlineProperties.length > 0 ? ' ' : '';
        return externalSnippet + `<AgGridReact${space}${this.inlineProperties.join(' ')} />`;
    }

    addComment() {
        return ''; // react comments are added in-place
    }
}

// `as Type` casts are TypeScript, which esprima can't read. They are blanked out before parsing with the offsets kept, so node ranges still slice the original snippet.
const typeAssertionSource = String.raw`\s+as\s+[A-Za-z_$][\w$.]*(?:<[^<>]*>)?(?:\[\])*`;
const maskTypeAssertions = (snippet: string) =>
    snippet.replace(new RegExp(String.raw`(?<=[}\])])` + typeAssertionSource, 'g'), (match) =>
        match.replace(/[^\n]/g, ' ')
    );

// a cast after a top-level property's value is outside its node, so extend the node to keep the cast in the slice
const includeTypeAssertions = (body, snippet: string) => {
    const typeAssertion = new RegExp('^' + typeAssertionSource);
    body.filter(isVarDeclaration)
        .flatMap((declaration) => declaration.declarations)
        .filter((declarator) => declarator.init && isObjectExpr(declarator.init))
        .flatMap((declarator) => declarator.init.properties)
        .forEach((property) => {
            const cast = snippet.slice(property.range[1]).match(typeAssertion);
            if (cast) {
                property.range[1] += cast[0].length;
            }
        });
};

const isJsLiteralValue = (value: string) => {
    value = value.trim();
    if (value === 'null' || value === 'undefined') {
        return true; // null or undefined
    }
    if (value === 'true' || value === 'false') {
        return true; // A boolean literal
    }
    if (value.startsWith('"') && value.endsWith('"')) {
        return true; // A string literal
    }
    if (value.startsWith("'") && value.endsWith("'")) {
        return true; // A string literal
    }
    if (!isNaN(value as any) || value === 'NaN') {
        return true; // A number
    }
    return false;
};

// This function associates comments with the correct node as comments returned in a separate array by 'esprima'
const addCommentsToTree = (tree) => {
    // store comments with locations for easy lookup
    const commentsMap = tree.comments.reduce((acc, comment) => {
        acc[comment.loc.start.line] = comment.value;
        return acc;
    }, {});

    // decorate nodes with comments
    const parseTree = (node) => {
        if (Array.isArray(node)) {
            node.forEach((n) => parseTree(n));
        } else if (isVarDeclaration(node)) {
            node.declarations.forEach((n) => parseTree(n));
        } else if (isVarDeclarator(node)) {
            node.comment = commentsMap[node.loc.start.line - 1];
            if (node.init.properties) {
                node.init.properties.forEach((n) => parseTree(n));
            }
        } else {
            node.comment = commentsMap[node.loc.start.line - 1];
            if (isObjectProperty(node)) {
                parseTree(node.value.properties);
            } else if (isArrayExpr(node)) {
                parseTree(node.value.elements);
            } else if (isObjectExpr(node)) {
                parseTree(node.properties);
            }
        }
    };

    const root = tree.body;
    parseTree(root);

    return root;
};

const isUseStateProp = (propName) => ['columnDefs', 'rowData'].includes(propName);

const isUseMemoProp = (propName) =>
    [
        'aggFuncs',
        'autoGroupColumnDef',
        'chartThemeOverrides',
        'chartToolPanelsDef',
        'columnTypes',
        'selectionColumnDef',
        'customChartThemes',
        'dataTypeDefinitions',
        'defaultColDef',
        'defaultColGroupDef',
        'defaultExcelExportParams',
        'defaultCsvExportParams',
        'excelStyles',
        'popupParent',
        'cellSelection',
        'rowSelection',
        'sideBar',
        'statusBar',
        'autoSizeStrategy',
        'rowNumbers',
        'rowClass',
        'rowClassRules',
        'rowStyle',
        'detailCellRendererParams',
    ].includes(propName);

const isUseCallbackProp = (propName) =>
    [
        'getDataPath',
        'getRowId',
        'getRowClass',
        'getRowStyle',
        'processPivotResultColDef',
        'processPivotResultColGroupDef',
    ].includes(propName);

// removes a tab spacing from the beginning of each line after first
const decreaseIndent = (codeBlock, times = 1) => {
    const functionArr = codeBlock.split('\n');
    const firstLine = functionArr.shift();
    const res = functionArr.map((line) => line.substring(4 * times));
    res.unshift(firstLine);
    return res.join('\n');
};

// using spaces rather than tabs for accurate test matching
const tab = (n) => (n > 0 ? new Array(n * 4).fill(' ').join('') : '');

const getName = (node) => node.key.name;
const getReactValue = (node) => {
    const value = node.value.value;
    return typeof value === 'string' ? `"${value}"` : `{${value}}`;
};

// the value must not contain double quotes, which would come out escaped
const toSingleQuotedLiteral = (value: string) => `'${JSON.stringify(value).slice(1, -1).replace(/'/g, "\\'")}'`;

const isEventHandlerName = (name) => /^on[A-Z]/.test(name);
const capitalise = (str) => str[0].toUpperCase() + str.substr(1);
const isProperty = (node) => node.type === 'Property';
const isObjectProperty = (node) => isProperty(node) && node.value.type === 'ObjectExpression';
const isObjectExpr = (node) => node.type === 'ObjectExpression';
const isArrayExpr = (node) => node.value && node.value.type === 'ArrayExpression';
const isVarDeclaration = (node) => node.type === 'VariableDeclaration' && Array.isArray(node.declarations);
const isVarDeclarator = (node) => node.type === 'VariableDeclarator';
const isExprStatement = (node) => node.type === 'ExpressionStatement';
const isLabelStatement = (node) => node.type === 'LabeledStatement';
const isBlockStatement = (node) => node.type === 'BlockStatement';
const isScalarExpr = (node) =>
    node.type === 'Literal' ||
    node.type === 'Identifier' ||
    (node.type === 'UnaryExpression' && isScalarExpr(node.argument));
const isLiteralExpr = (node) =>
    (node.type === 'Literal' && !node.regex) || (node.type === 'UnaryExpression' && isLiteralExpr(node.argument));
const isImportDeclaration = (node) => node.type === 'ImportDeclaration';
