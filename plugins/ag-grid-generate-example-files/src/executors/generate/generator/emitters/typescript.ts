import {
    addBindingImports,
    findLocaleImport,
    getEnableAGTestIdLogic,
    getIntegratedDarkModeCode,
    getPropertyInterfaces,
    getTypeImports,
    wrapTearDownExample,
} from '../transformation-scripts/parser-utils';
import type { ParsedBindings } from '../types';
import { deepCloneObject } from '../utils/deepCloneObject';
import { formatFile } from '../utils/fileFormatUtils';
import { getEntryFileName, getMainFileName } from '../utils/fileUtils';
import type { ConfigGenerator } from '../utils/frameworkFilesGenerator';

function getImports(bindings: ParsedBindings, currFile: string): string[] {
    const { imports: bindingImports, properties } = bindings;
    const imports = [];

    const localeImport = findLocaleImport(bindingImports);
    if (localeImport) {
        imports.push(`import { ${localeImport.imports.join(', ')} } from '@ag-grid-community/locale';`);
    }

    const bImports = [...(bindingImports || [])];
    const propertyInterfaces = getPropertyInterfaces(properties, currFile);
    if (propertyInterfaces.length > 0) {
        bImports.push(...getTypeImports(propertyInterfaces));
    }

    if (bImports.length > 0) {
        addBindingImports(bImports, imports, false);
    }

    imports.push(getEnableAGTestIdLogic());

    return imports;
}

function getTearDownCode(exampleCode: string): string {
    const apisPresent = ['gridApi', 'topApi', 'bottomApi', 'leftApi', 'rightApi'].filter((api) =>
        exampleCode.includes(api)
    );
    if (apisPresent.length === 0) {
        return '';
    }

    return `(<any>window).tearDownExample = () => [${apisPresent.join()}].forEach(api => api?.destroy());`;
}

function emitMainTs(bindings: ParsedBindings, mainFilePath: string, tsFile: string): string {
    const { externalEventHandlers } = bindings;

    let toAttach = '';
    if (externalEventHandlers?.length > 0) {
        const externalBindings = externalEventHandlers.map((e) => ` (<any>window).${e.name} = ${e.name};`);
        toAttach = [
            '\n',
            "if (typeof window !== 'undefined') {",
            '// Attach external event handlers to window so they can be called from index.html',
            ...externalBindings,
            wrapTearDownExample(getTearDownCode(tsFile)),
            '}',
        ].join('\n');
    }

    let unWrapped = tsFile
        .replace(/(.*DOMContentLoaded.*)\n((.|\n)*?)(\n}\))/g, '$2')
        .replace('// setup the grid after the page has finished loading', '');

    if (unWrapped.includes('DOMContentLoaded')) {
        console.error('DomContentLoaded replace failed for', mainFilePath);
        throw Error('DomContentLoaded replace failed for ' + mainFilePath);
    }

    const importStrings = getImports(bindings, unWrapped);
    const formattedImports = `${importStrings.join('\n')}\n`;

    unWrapped = unWrapped.replace(/import ((.|\n)*?)from.*\n/g, '');

    let result = `${formattedImports}${unWrapped} ${toAttach || ''} ${getIntegratedDarkModeCode(bindings.exampleName, true, 'gridApi') ?? ''}`;

    if (!result.includes('tearDownExample')) {
        result += wrapTearDownExample(`if (typeof window !== 'undefined') {${getTearDownCode(result)} }`);
    }

    return result;
}

export const typescriptEmitter: ConfigGenerator = async ({
    isDev,
    indexHtml,
    otherScriptFiles,
    componentScriptFiles,
    transformEntryFile,
    model,
}) => {
    const internalFramework = 'typescript';
    const entryFileName = getEntryFileName(internalFramework)!;
    const mainFileName = getMainFileName(internalFramework)!;

    let mainTs = emitMainTs(deepCloneObject(model.bindings), mainFileName, model.entryFile);

    if (transformEntryFile) {
        mainTs = transformEntryFile({ entryFile: mainTs });
    }

    mainTs = await formatFile(internalFramework, mainTs, isDev);

    const scriptFiles = { ...otherScriptFiles, ...componentScriptFiles };

    return {
        files: {
            ...scriptFiles,
            [entryFileName]: mainTs,
            'index.html': indexHtml,
        },
    };
};
