export type TransformTsFileExt = undefined | '.js' | '.tsx';

export interface ExampleSettings {
    enterprise?: boolean;
}

export type FileContents = Record<string, string>;

export interface GeneratedContents {
    files: FileContents;
    entryFileName: string;
    mainFileName: string;
    sourceFileList: string[];
    scriptFiles: string[];
    styleFiles: string[];
    packageStyleFiles?: string[];
    isEnterprise: boolean;
    isLocale?: boolean;
    isIntegratedCharts?: boolean;
    hasExampleConsoleLog?: boolean;
    hasSimpleHtml?: boolean;
    scriptNonce?: string;
    boilerPlateFiles: FileContents;
    packageJson: Record<string, string>;
    extras?: string[];
    supportedFrameworks?: InternalFramework[];
    excluded?: boolean;
}

// Make sure to update the Nx plugin copy of this interface when making changes.
export interface ExampleSubstitutions {
    '${baseWWWUrl}': string;
}

export type InternalFramework = 'vanilla' | 'typescript' | 'reactFunctional' | 'reactFunctionalTs' | 'angular' | 'vue3';

export const TYPESCRIPT_INTERNAL_FRAMEWORKS: InternalFramework[] = ['typescript', 'reactFunctionalTs', 'angular'];
