import type { ExecutorContext } from '@nx/devkit';
import { getAiApiExampleUrl, readFile, readJSONFile, writeFile } from 'ag-shared/plugin-utils';
import fs from 'fs/promises';
import path from 'path';

import { readGridOptionsType } from '../../../gridOptionsTypes/gridOptionsTypesFile';
import { EXAMPLE_STYLE_FILE_NAME, SOURCE_ENTRY_FILE_NAME } from './generator/constants';
import type { GeneratorKind, GeneratorSelection } from './generator/generatorSelection';
import { resolveGeneratorSelection } from './generator/generatorSelection';
import { buildExampleModel } from './generator/model/exampleModel';
import gridVanillaSrcParser from './generator/transformation-scripts/grid-vanilla-src-parser';
import {
    DARK_INTEGRATED_START,
    getEnableAGTestIdLogic,
    getIntegratedDarkModeCode,
    removeModuleRegistration,
    wrapTearDownExample,
} from './generator/transformation-scripts/parser-utils';
import type { ExampleConfig, GeneratedContents, GridOptionsType, InternalFramework } from './generator/types';
import { FRAMEWORKS, TYPESCRIPT_INTERNAL_FRAMEWORKS } from './generator/types';
import { formatFile } from './generator/utils/fileFormatUtils';
import {
    convertTsxToJsx,
    getBoilerPlateFiles,
    getEntryFileName,
    getFileList,
    getHasExampleConsoleLog,
    getHasSimpleHtml,
    getIsEnterprise,
    getIsLocale,
    getMainFileName,
    getProvidedExampleFiles,
    getProvidedExampleFolder,
    getScriptNonce,
    getTransformTsFileExt,
} from './generator/utils/fileUtils';
import { frameworkFilesGenerator, newFrameworkFilesGenerator } from './generator/utils/frameworkFilesGenerator';
import type { TransformEntryFile } from './generator/utils/frameworkFilesGenerator';
import { getConsoleLogSnippet } from './generator/utils/getConsoleLogSnippet';
import { getHtmlFiles } from './generator/utils/getHtmlFiles';
import { getOtherScriptFiles, getUseFetchJsonFile } from './generator/utils/getOtherScriptFiles';
import { getPackageJson } from './generator/utils/getPackageJson';
import { resolveSharedFakeServer } from './generator/utils/getSharedFakeServer';
import { getStyleFiles } from './generator/utils/getStyleFiles';
import { addSharedInterfaces } from './generator/utils/sharedInterfaces';

export type ExecutorOptions = {
    mode: 'dev' | 'prod';
    outputPath: string;
    examplePath: string;
    inputs: string[];
    output: string;
    writeFiles: boolean;
    /** Old or new generator per framework; resolved from `AG_EXAMPLE_GEN_NEW` when absent. */
    generatorSelection?: GeneratorSelection;
    /** Only generate these frameworks; all of them when absent. */
    frameworks?: InternalFramework[];
};

/**
 * How each framework of an example was produced: by the old or new generator, or not generated
 * because `supportedFrameworks` excludes it or `provided/` supplies its files.
 */
export type VariantSource = GeneratorKind | 'excluded' | 'provided';
export type GeneratorsUsed = Partial<Record<InternalFramework, VariantSource>>;

export default async function (
    options: ExecutorOptions,
    _ctx: ExecutorContext,
    gridOptionsTypes = readGridOptionsType()
) {
    try {
        const generators = await generateFiles(options, gridOptionsTypes);

        return { success: true, terminalOutput: `Generating example [${options.examplePath}]`, generators };
    } catch (e) {
        console.error(e);
        return { success: false };
    }
}

const getExampleFolderParts = ({ exampleFolder }: { exampleFolder: string }) => {
    const folders = exampleFolder.split('/');
    const pageName = folders[folders.length - 3];
    const exampleName = folders[folders.length - 1];

    return {
        pageName,
        exampleName,
    };
};

async function getSourceFileList(folderPath: string): Promise<string[]> {
    const sourceFileList = await fs.readdir(folderPath);
    if (!sourceFileList.includes(SOURCE_ENTRY_FILE_NAME)) {
        throw new Error('Unable to find example entry-point at: ' + folderPath);
    }
    return sourceFileList;
}

async function getProvidedFiles(folderPath: string) {
    const frameworkProvidedExamples = {};

    for await (const internalFramework of FRAMEWORKS) {
        const files = getProvidedExampleFiles({ folderPath, internalFramework });

        if (files.length > 0) {
            const providedExampleBasePath = getProvidedExampleFolder({
                folderPath,
                internalFramework,
            });
            const providedExampleEntries = await Promise.all(
                files.map(async (fileName) => {
                    const contents = (await fs.readFile(path.join(providedExampleBasePath, fileName))).toString(
                        'utf-8'
                    );
                    return [fileName, contents];
                })
            );
            const asObj = Object.fromEntries(providedExampleEntries);
            frameworkProvidedExamples[internalFramework] = asObj;
        }
    }
    return frameworkProvidedExamples;
}

export async function generateFiles(
    options: ExecutorOptions,
    gridOptionsTypes: Record<string, GridOptionsType>
): Promise<GeneratorsUsed> {
    const generatorSelection = options.generatorSelection ?? resolveGeneratorSelection();
    const frameworks = options.frameworks ?? FRAMEWORKS;
    const generators: GeneratorsUsed = {};
    const isDev = options.mode === 'dev';
    const folderPath = options.examplePath;
    const { pageName, exampleName } = getExampleFolderParts({ exampleFolder: folderPath });

    if (!pageName || !exampleName) {
        throw new Error('Invalid example folder path: ' + folderPath);
    }

    const sourceFileList = await getSourceFileList(folderPath);
    if (sourceFileList === undefined) {
        return generators;
    }

    let exampleConfig: ExampleConfig = {};
    if (sourceFileList.includes('exampleConfig.json')) {
        exampleConfig = await readJSONFile(path.join(folderPath, 'exampleConfig.json'));
    }
    const entryFilePath = path.join(folderPath, SOURCE_ENTRY_FILE_NAME);

    const [sourceEntryFile, indexHtml, styleFiles] = await Promise.all([
        readFile(entryFilePath),
        readFile(path.join(folderPath, 'index.html')),
        getStyleFiles({ folderPath, sourceFileList }),
    ]);
    const { entryFile, sharedFiles } = await resolveSharedFakeServer({
        folderPath,
        entryFile: sourceEntryFile,
        sourceFileList,
    });
    const htmlFiles = await getHtmlFiles({ folderPath, sourceFileList });

    const isEnterprise = getIsEnterprise({ entryFile });
    // The locale import can live in any source file (e.g. a shared `data.ts`), not just the entry
    // file, so scan every source file to decide whether the locale dependency/script is required.
    const sourceFileContents = await getFileList({ folderPath, fileList: sourceFileList });
    const isLocale = Object.values(sourceFileContents).some((contents) => getIsLocale({ entryFile: contents }));

    const frameworkProvidedExamples = sourceFileList.includes('provided') ? await getProvidedFiles(folderPath) : {};

    const { bindings, typedBindings } = gridVanillaSrcParser(
        folderPath,
        entryFile,
        indexHtml,
        frameworkProvidedExamples,
        gridOptionsTypes
    );

    const model = buildExampleModel(typedBindings, entryFile);
    const isIntegratedCharts = typedBindings.imports.some((m) => m.module.includes('ag-charts'));

    let interfaceContents = undefined;
    if (sourceFileList.includes('interfaces.ts')) {
        interfaceContents = {
            'interfaces.ts': await readFile(path.join(folderPath, 'interfaces.ts')),
        };
    }

    for (const internalFramework of frameworks) {
        if (exampleConfig.supportedFrameworks && !exampleConfig.supportedFrameworks.includes(internalFramework)) {
            const result = { excluded: true, ...exampleConfig } as any;
            writeContents(options, internalFramework, result);
            generators[internalFramework] = 'excluded';
            continue;
        }

        const generator = generatorSelection[internalFramework];
        const getFrameworkFiles = (generator === 'new' ? newFrameworkFilesGenerator : frameworkFilesGenerator)[
            internalFramework
        ];
        if (!getFrameworkFiles) {
            throw new Error(`No entry file config generator for '${internalFramework}'`);
        }

        const boilerPlateFiles = await getBoilerPlateFiles(internalFramework);
        const entryFileName = getEntryFileName(internalFramework)!;
        const mainFileName = getMainFileName(internalFramework)!;
        const scriptNonce = getScriptNonce(htmlFiles)!;
        const provideFrameworkFiles = getProvidedFrameworkFiles(internalFramework, frameworkProvidedExamples);

        const packageJson = getPackageJson({
            isLocale,
            internalFramework,
            isIntegratedCharts,
        });
        const frameworkExampleConfig = {
            ...exampleConfig,
            ...(provideFrameworkFiles ? provideFrameworkFiles['exampleConfig.json'] : {}),
        };

        const [otherScriptFiles, componentScriptFiles] = await getOtherScriptFiles({
            folderPath,
            sourceFileList,
            transformTsFileExt: getTransformTsFileExt(internalFramework),
            internalFramework,
            sharedFiles,
        });
        const hasExampleConsoleLog = exampleConfig.hideConsoleLogger
            ? false
            : [
                  entryFile,
                  ...Object.values(otherScriptFiles),
                  ...Object.values(componentScriptFiles),
                  ...(provideFrameworkFiles ? Object.values(provideFrameworkFiles) : []),
              ].some((file: string) => {
                  return getHasExampleConsoleLog({ contents: file });
              });
        const hasSimpleHtml = getHasSimpleHtml({ contents: indexHtml });

        const transformEntryFile: TransformEntryFile = ({ entryFile }) => {
            let transformedEntryFile = entryFile;

            if (hasExampleConsoleLog) {
                transformedEntryFile =
                    getConsoleLogSnippet({ pageName, exampleName, logError: isDev }) + '\n' + transformedEntryFile;
            }

            return transformedEntryFile;
        };

        let files = {};
        let scriptFiles = [];
        let packageStyleFiles: string[] = [];
        const mergedStyleFiles = { ...styleFiles };
        if (provideFrameworkFiles === undefined) {
            try {
                const result = await getFrameworkFiles({
                    entryFile,
                    indexHtml,
                    isEnterprise,
                    isDev,
                    bindings,
                    typedBindings,
                    componentScriptFiles,
                    otherScriptFiles,
                    styleFiles,
                    ignoreDarkMode: false,
                    transformEntryFile,
                    exampleConfig: frameworkExampleConfig,
                    model,
                });
                generators[internalFramework] = generator;
                files = result.files;
                scriptFiles = result.scriptFiles;
                packageStyleFiles = result.packageStyleFiles ?? [];
            } catch (e) {
                throw new Error(`Error generating files for ${internalFramework} in '${folderPath}': ${e}`, {
                    cause: e,
                });
            }
        } else {
            generators[internalFramework] = 'provided';
            scriptFiles = await processProvidedFiles(
                internalFramework,
                scriptFiles,
                entryFileName,
                provideFrameworkFiles,
                mergedStyleFiles,
                transformEntryFile,
                isIntegratedCharts,
                mainFileName,
                folderPath,
                isDev
            );
        }

        // Framework entry files import the example's own stylesheets, so only the shared one is linked
        const styleFilesKeys = (['typescript', 'vanilla'] as InternalFramework[]).includes(internalFramework)
            ? Object.keys(mergedStyleFiles)
            : [EXAMPLE_STYLE_FILE_NAME];
        let mergedFiles = {
            ...mergedStyleFiles,
            ...htmlFiles,
            ...files,
            ...provideFrameworkFiles,
            ...interfaceContents,
        };
        if (internalFramework === 'reactFunctional' || internalFramework === 'reactFunctionalTs') {
            if (mergedFiles[mainFileName].includes('useFetchJson')) {
                mergedFiles['useFetchJson.' + (internalFramework === 'reactFunctionalTs' ? 'tsx' : 'jsx')] =
                    getUseFetchJsonFile(internalFramework);
            }
        }

        if (TYPESCRIPT_INTERNAL_FRAMEWORKS.includes(internalFramework)) {
            addSharedInterfaces(mergedFiles);
        }

        // Keep the spec files from the main script files
        const specFiles = scriptFiles?.filter((file) => file.endsWith('.spec.ts') || file.endsWith('.spec.js')) ?? [];
        scriptFiles = scriptFiles?.filter((file) => !specFiles.includes(file));

        // Stable random for tests and examples but not for examples that have a web worker as they can't access window.agRandom
        if (!exampleConfig.usesWebWorker) {
            scriptFiles = useAgRandom(scriptFiles);
            mergedFiles = useAgRandom(mergedFiles);
        }

        // Replace EXAMPLE_ENV placeholders
        const exampleEnvVars: Record<string, string | undefined> = {
            AI_API_URL: getAiApiExampleUrl(isDev),
        };
        for (const [fileName, content] of Object.entries(mergedFiles)) {
            if (typeof content !== 'string') {
                continue;
            }
            const updated = content.replace(/\{\{EXAMPLE_ENV:([^}]+)\}\}/g, (_match, key) => {
                return exampleEnvVars[key] ?? '';
            });
            if (updated !== content) {
                mergedFiles[fileName] = updated;
            }
        }

        // Replace files with provided examples
        const result: GeneratedContents = {
            isEnterprise,
            isLocale,
            isIntegratedCharts,
            hasExampleConsoleLog,
            hasSimpleHtml,
            scriptNonce,
            entryFileName,
            mainFileName,
            sourceFileList,
            scriptFiles: scriptFiles!,
            specFiles,
            styleFiles: styleFilesKeys,
            ...(packageStyleFiles.length > 0 && { packageStyleFiles }),
            htmlFiles: Object.keys(htmlFiles),
            files: mergedFiles,
            boilerPlateFiles,
            packageJson,
            ...frameworkExampleConfig,
        };

        await writeContents(options, internalFramework, result);
    }

    return generators;
}

function getProvidedFrameworkFiles(
    internalFramework: string,
    frameworkProvidedExamples: any
): Record<string, any> | undefined {
    const providedFramework = internalFramework === 'reactFunctional' ? 'reactFunctionalTs' : internalFramework;
    const provideFrameworkFiles = frameworkProvidedExamples[providedFramework]
        ? { ...frameworkProvidedExamples[providedFramework] }
        : undefined;
    return provideFrameworkFiles;
}

/** Lets the docs e2e unmount a provided React example, as the generator does for generated ones. */
function addProvidedReactTearDown(fileContent: string, folderPath: string): string {
    if (fileContent.includes('tearDownExample')) {
        return fileContent;
    }
    if (!fileContent.includes('const root = createRoot(')) {
        throw new Error(
            `Provided example ${folderPath}/provided/reactFunctionalTs/index.tsx must mount with \`const root = createRoot(...)\` so the docs e2e can unmount it`
        );
    }
    return fileContent + '\n' + wrapTearDownExample('(window as any).tearDownExample = () => root.unmount();');
}

/** Lets the docs e2e unmount a provided Vue example, as the generator does for generated ones. */
function addProvidedVueTearDown(fileContent: string, folderPath: string): string {
    if (fileContent.includes('tearDownExample')) {
        return fileContent;
    }
    const inlineMount = /createApp\((\w+)\)\.mount\('#app'\);/;
    const withApp = fileContent.replace(inlineMount, "const app = createApp($1);\napp.mount('#app');");
    if (!withApp.includes('const app = createApp(')) {
        throw new Error(
            `Provided example ${folderPath}/provided/vue3/main.ts must mount with \`createApp(...).mount('#app')\` or \`const app = createApp(...)\` so the docs e2e can unmount it`
        );
    }
    return withApp + '\n' + wrapTearDownExample('(window as any).tearDownExample = () => app.unmount();');
}

// process the provided files and updates the file collections passed into it
async function processProvidedFiles(
    internalFramework: InternalFramework,
    scriptFiles: any[],
    entryFileName: string,
    provideFrameworkFiles: any,
    mergedStyleFiles: { [x: string]: string },
    transformEntryFile: TransformEntryFile,
    isIntegratedCharts: boolean,
    mainFileName: string,
    folderPath: string,
    isDev: boolean
) {
    if (internalFramework === 'vanilla') {
        // NOTE: Vanilla provided examples, we need to include the entryfile
        scriptFiles = [entryFileName];
    }

    for (const fileName of Object.keys(provideFrameworkFiles)) {
        let writeToFileName = fileName;
        if (internalFramework === 'reactFunctional') {
            // convert tsx files to jsx
            writeToFileName = fileName.replace('.tsx', '.jsx');
        }
        if (fileName.endsWith('.css')) {
            mergedStyleFiles[fileName] = provideFrameworkFiles[fileName];
        } else {
            let fileContent = provideFrameworkFiles[fileName];
            if (fileContent) {
                if (internalFramework === 'vanilla') {
                    fileContent = removeModuleRegistration(fileContent);
                }
                if (
                    (internalFramework === 'reactFunctional' || internalFramework === 'reactFunctionalTs') &&
                    fileName === 'index.tsx'
                ) {
                    fileContent = addProvidedReactTearDown(fileContent, folderPath);
                }
                if (internalFramework === 'vue3' && fileName === 'main.ts') {
                    fileContent = addProvidedVueTearDown(fileContent, folderPath);
                }

                provideFrameworkFiles[writeToFileName] = fileContent;

                if (internalFramework === 'reactFunctional' && fileName.endsWith('.tsx')) {
                    // convert tsx files to jsx
                    provideFrameworkFiles[writeToFileName] = convertTsxToJsx(provideFrameworkFiles[writeToFileName]);
                    // remove the tsx file version
                    delete provideFrameworkFiles[fileName];
                }
            }
        }

        if (internalFramework === 'reactFunctional' && fileName === 'interfaces.ts') {
            // interfaces.ts is just a type file so delete it
            delete provideFrameworkFiles[fileName];
        }

        if (provideFrameworkFiles[writeToFileName]?.length > 0 && !writeToFileName.endsWith('.css')) {
            provideFrameworkFiles[writeToFileName] = await formatFile(
                internalFramework,
                provideFrameworkFiles[writeToFileName],
                isDev
            );
        }

        if (internalFramework === 'reactFunctional' || internalFramework === 'reactFunctionalTs') {
            // add use client to the provided files if they contain AgGridReact
            let fileContent = provideFrameworkFiles[writeToFileName];
            if (!fileContent) {
                // console.log(`No content for ${writeToFileName} ${fileName}, ${internalFramework}`);
            } else {
                // if the useFetchJson hook is used in the provided files, add the import
                if (fileContent.includes('useFetchJson') && !fileContent.includes('./useFetchJson')) {
                    const importStr = "import { useFetchJson } from './useFetchJson';\n";
                    fileContent = importStr + fileContent;
                }
                if (fileContent.includes('AgGridReact') && !fileContent.includes('use client')) {
                    const useClientCode = "'use client';\n";
                    fileContent = useClientCode + fileContent;
                }
                provideFrameworkFiles[writeToFileName] = fileContent;
            }
        }

        // Add Dark Mode code to the provided files if they are an integrated example
        if (isIntegratedCharts && writeToFileName === mainFileName) {
            const code =
                getIntegratedDarkModeCode(folderPath, TYPESCRIPT_INTERNAL_FRAMEWORKS.includes(internalFramework)) ?? '';
            const fileContent = provideFrameworkFiles[writeToFileName];
            const providedPlaceholder = '/** PROVIDED EXAMPLE DARK INTEGRATED **/';
            if (
                !fileContent.includes(providedPlaceholder) &&
                !fileContent.includes(DARK_INTEGRATED_START) // might have already been replaced
            ) {
                throw new Error(
                    `Provided example ${folderPath}/provided/${internalFramework}/${writeToFileName} does not contain the expected comment: ${providedPlaceholder} in gridReady code for an example that includes integrated charts`
                );
            }
            provideFrameworkFiles[writeToFileName] = provideFrameworkFiles[writeToFileName].replace(
                providedPlaceholder,
                code
            );
        }

        if (writeToFileName === mainFileName) {
            // Add testId setup to the main file for provided examples
            const isUmd = internalFramework === 'vanilla';
            const testIdSetup = getEnableAGTestIdLogic(isUmd);
            provideFrameworkFiles[writeToFileName] = testIdSetup + '\n\n' + provideFrameworkFiles[writeToFileName];
        }
    }

    // Transform entry file
    const transformMainFile = internalFramework === 'angular' ? mainFileName : entryFileName;
    provideFrameworkFiles[transformMainFile] = transformEntryFile({
        entryFile: provideFrameworkFiles[transformMainFile],
    });

    return scriptFiles;
}

async function writeContents(
    options: ExecutorOptions,
    internalFramework: InternalFramework,
    result: GeneratedContents
) {
    if (options.writeFiles) {
        for (const file in result.files) {
            const value = result.files[file];
            if (value !== undefined) {
                await writeFile(path.join(options.outputPath, internalFramework, file), value);
            }
        }
    }
    const outputPath = path.join(options.outputPath, internalFramework, 'contents.json');
    await writeFile(outputPath, JSON.stringify(result));

    const errors: string[] = [];
    for (const name in result.files) {
        const value = result.files[name];
        if (value !== undefined && typeof value !== 'string') {
            errors.push(`${outputPath}: non-string file content, ${name} ${typeof value}`);
        }
    }
    if (errors.length > 0) {
        throw new Error(errors.join('\n'));
    }
}

// We want to replace Math.random() calls with agRandom() calls in the example runner so that tests are predictable.
function useAgRandom<T extends string[] | Record<string, string>>(scripts: T): T {
    if (!scripts) {
        return scripts;
    }

    const replacer = (value: string) => value.replace(/Math\.random\(\)/g, 'window.agRandom()');

    if (Array.isArray(scripts)) {
        for (let i = 0; i < scripts.length; i++) {
            scripts[i] = replacer(scripts[i]);
        }
        return scripts;
    }

    Object.keys(scripts).forEach((key) => {
        const value = scripts[key];
        if (typeof value === 'string') {
            scripts[key] = replacer(value);
        }
    });
    return scripts;
}

// nx run ag-grid-docs:generate-examples --skip-nx-cache
// node --inspect-brk ./plugins/ag-grid-generate-example-files/dist/src/executors/generate/executor.js
// console.log('should generate');
// generateFiles(
//     {
//         examplePath: 'documentation/ag-grid-docs/src/content/docs/tree-data-group-column/_examples/custom-component',
//         mode: 'dev',
//         inputs: [],
//         output: '',
//         outputPath: 'dist/generated-examples/ag-grid-docs/docs/tree-data-group-column/_examples/custom-component',
//         writeFiles: true,
//     },
//     {}
// ).then(() => console.log('done'));
