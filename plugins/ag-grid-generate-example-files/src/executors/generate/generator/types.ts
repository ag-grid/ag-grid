import type { GridOptionUpdate } from './model/exampleModel';

export type TransformTsFileExt = undefined | '.js' | '.tsx' | '.jsx';

export interface ExampleSettings {
    enterprise?: boolean;
}

export type FileContents = Record<string, string>;

/** Matches the JSON file exampleConfig.json and the schema defined in .vscode/settings.json */
export interface ExampleConfig {
    extras?: string[];
    noStyle?: boolean;
    licenseKey?: boolean;
    supportedFrameworks?: InternalFramework[];
    vue3VModel?: boolean;
    hideConsoleLogger?: boolean;
    /**
     * Example uses `#myGrid`, which needs to be generated in framework examples
     */
    myGridReference?: boolean;

    usesWebWorker?: boolean;
}

export interface BindingImport {
    isNamespaced: boolean;
    module: string;
    namedImport?: string;
    imports: string[];
}

export interface InlineGridStyles {
    width: string;
    height: string;
    className?: string;
}
export interface EventHandler {
    name: string;
    handlerName: string;
    handler: string;
    /** The types of an inline handler's event parameter, which the handler is given as it is moved out of the grid options. */
    typings?: GridOptionsType;
}
export interface ExternalEventHandlers {
    name: string;
    params: string[];
    body: string;
}

export interface DataCallback {
    url: string;
    callback: string;
    totalRows?: number;
    /** The type the callback declares for the fetched data, e.g. `any[]` */
    dataType?: string;
}
export interface Property {
    name: string;
    value: string;
    typings: GridOptionsType;
}
export interface Component {
    name: string;
    value: string;
}

export interface GridOptionsType {
    typeName: string;
    typesToInclude: string[];
}

export interface ParsedBindings {
    eventHandlers: EventHandler[];
    properties: Property[];
    components: Component[];
    vuePropertyBindings: Record<string, any>;
    defaultColDef: string;
    autoGroupColumnDef: string;
    onGridReady: string;
    globalComponents: string[];
    parsedColDefs: string;
    instanceMethods: string[];
    externalEventHandlers: ExternalEventHandlers[];
    utils: string[];
    declarations: string[];
    callbackDependencies: Record<string, any>;
    template: string;
    imports: BindingImport[];
    typeDeclares: string[];
    classes: string[];
    interfaces: string[];
    exampleName: string;
    moduleRegistration: string | undefined;
    inlineGridStyles: InlineGridStyles;
    data: DataCallback;
    tData: string;
    gridOptionUpdates: GridOptionUpdate[];
}

export interface GeneratedContents extends ExampleConfig {
    isEnterprise: boolean;
    isIntegratedCharts?: boolean;
    isLocale?: boolean;
    hasExampleConsoleLog?: boolean;
    hasSimpleHtml?: boolean;
    entryFileName: string;
    mainFileName: string;
    files: FileContents;
    sourceFileList: string[];
    scriptFiles: string[];
    specFiles: string[];
    styleFiles: string[];
    /** Vanilla only: static CSS files imported from the grid package, e.g. `ag-grid-community/css/ag-grid.css` */
    packageStyleFiles?: string[];
    htmlFiles: string[];
    boilerPlateFiles: FileContents;
    packageJson: Record<string, any>;
}

// Make sure to update the Astro copy of this interface when making changes.
export interface ExampleSubstitutions {
    '${baseWWWUrl}': string;
}

export type InternalFramework = 'vanilla' | 'typescript' | 'reactFunctional' | 'reactFunctionalTs' | 'angular' | 'vue3';

export const FRAMEWORKS: InternalFramework[] = [
    'vanilla',
    'typescript',
    'reactFunctional',
    'reactFunctionalTs',
    'angular',
    'vue3',
];
export const TYPESCRIPT_INTERNAL_FRAMEWORKS: InternalFramework[] = [
    'typescript',
    'reactFunctionalTs',
    'angular',
    'vue3',
];
