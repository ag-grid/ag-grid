import {
    extractDevValidationsArgs,
    getEnableAGTestIdLogic,
    getIntegratedDarkModeCode,
    getStaticCssImports,
    getVanillaDevValidationsPreamble,
    readAsJsFile,
    removeModuleRegistration,
} from '../transformation-scripts/parser-utils';
import { formatFile } from '../utils/fileFormatUtils';
import { getEntryFileName } from '../utils/fileUtils';
import type { ConfigGenerator } from '../utils/frameworkFilesGenerator';

// The example generator does not currently extract grid imports in the component files
// This is a shortcut to be able to support adding support for agGrid.isCombinedFilterModel in a custom component file
const AG_GRID_EXPORTED_FUNCS_USED_IN_EXAMPLES_COMPS = ['isCombinedFilterModel'];

function regExpEscape(input: string) {
    return input.replace(/[-[\]{}()*+!<=:?./\\^$|#\s,]/g, '\\$&');
}

export const vanillaEmitter: ConfigGenerator = async ({
    isDev,
    indexHtml,
    componentScriptFiles,
    otherScriptFiles,
    transformEntryFile,
    model,
}) => {
    const internalFramework = 'vanilla';
    const entryFileName = getEntryFileName(internalFramework)!;
    let mainJs = readAsJsFile(model.entryFile, 'vanilla');

    const symbolsImportedGridPackage = model.bindings.imports
        .filter((i) => i.module.includes('ag-grid-') && !i.module.includes('@ag-grid-community/locale'))
        .flatMap((i) => i.imports);

    const importNamePattern = '\\b(' + [...symbolsImportedGridPackage].map(regExpEscape).join('|') + ')\\b';
    mainJs = mainJs.replace(new RegExp(importNamePattern, 'g'), 'agGrid.$&');

    if (componentScriptFiles) {
        const compImportNamePattern =
            '\\b(' + AG_GRID_EXPORTED_FUNCS_USED_IN_EXAMPLES_COMPS.map(regExpEscape).join('|') + ')\\b';
        for (const key in componentScriptFiles) {
            const compFile = componentScriptFiles[key];
            if (compFile) {
                componentScriptFiles[key] = compFile.replace(new RegExp(compImportNamePattern, 'g'), 'agGrid.$&');
            }
        }
    }

    const devValidationsArgs = extractDevValidationsArgs(mainJs);
    mainJs = removeModuleRegistration(mainJs);

    const integratedDarkModeCode = getIntegratedDarkModeCode(model.exampleName, false, 'gridApi') ?? '';
    mainJs = mainJs.replace(/agGrid\.createGrid(.*);/g, `agGrid.createGrid$1; ${integratedDarkModeCode}`);

    if (transformEntryFile) {
        mainJs = transformEntryFile({ entryFile: mainJs });
    }

    const enableDevValidations = getVanillaDevValidationsPreamble(devValidationsArgs);
    mainJs = enableDevValidations + '\n\n' + getEnableAGTestIdLogic(true) + '\n\n' + mainJs;

    mainJs = mainJs.replace(/^\s*[\r\n]/, '');

    const scriptFiles = { ...otherScriptFiles, ...componentScriptFiles };
    mainJs = await formatFile(internalFramework, mainJs, isDev);

    return {
        files: {
            ...scriptFiles,
            [entryFileName]: mainJs,
            'index.html': indexHtml,
        },
        scriptFiles: Object.keys(scriptFiles).concat(entryFileName),
        packageStyleFiles: getStaticCssImports(model.bindings.imports),
    };
};
