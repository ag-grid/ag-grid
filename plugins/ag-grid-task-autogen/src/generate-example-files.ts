import { DependencyType, validateDependency } from '@nx/devkit';
import type { CreateDependencies, RawProjectGraphDependency, TargetConfiguration } from '@nx/devkit';

export function createTask(parentProject: string, srcRelativeInputPath: string): Record<string, TargetConfiguration> {
    return {
        'generate-example': {
            dependsOn: [
                { projects: 'ag-grid-generate-example-files', target: 'build' },
                { projects: 'ag-grid-generate-example-files', target: '"copySrcFilesForGeneration"' },
                { projects: 'ag-grid-generate-example-files', target: 'build-grid-options-types' },
            ],
            executor: 'ag-grid-generate-example-files:generate',
            inputs: [
                '{projectRoot}/**',
                '!{projectRoot}/**/*.spec.*',
                '!{projectRoot}/**/*.test.*',
                // The GridOptions type surface reaches these tasks as a single cached JSON file
                // rather than as the ~620 community `.d.ts` files, so that building the community
                // types does not have to be sequenced ahead of every example.
                //
                // The file lives under the gitignored `dist/`, so `includeIgnored` hashes it from
                // disk rather than from Nx's workspace file map (which leaves it out). It sits
                // inside the declared output of `build-grid-options-types`, so Nx hashes these tasks
                // only after that dependency has written it.
                {
                    fileset: '{workspaceRoot}/dist/plugins/ag-grid-generate-example-files/gridOptionsTypes.json',
                    includeIgnored: true,
                },
                '{workspaceRoot}/plugins/ag-grid-generate-example-files/{dist,src}/**/*',
                `{workspaceRoot}/documentation/${parentProject}/src/example-fake-servers/**/*`,
                '{workspaceRoot}/documentation/ag-grid-docs/public/example-runner/**',
                { env: 'AG_EXAMPLE_FORMAT' },
                { env: 'AG_EXAMPLE_GEN_NEW' },
            ],
            outputs: ['{options.outputPath}'],
            cache: true,
            options: {
                mode: 'dev',
                examplePath: '{projectRoot}',
                outputPath: `dist/generated-examples/${parentProject}/${srcRelativeInputPath}`,
            },
            configurations: {
                production: {
                    mode: 'prod',
                },
                archive: {
                    mode: 'prod',
                },
                staging: {
                    mode: 'prod',
                },
            },
        },
    };
}

export const createDependencies: CreateDependencies = (opts, ctx) => {
    const { projects } = ctx;

    const result: ReturnType<CreateDependencies> = [];
    for (const [name, config] of Object.entries(projects)) {
        if (!config.tags?.includes('type:generated-example')) {
            continue;
        }

        const parent = config.tags?.find((t) => t.startsWith('scope:'))?.split(':')[1];
        if (!parent) {
            continue;
        }

        const dependency: RawProjectGraphDependency = {
            source: `${parent}`,
            target: `${name}`,
            type: DependencyType.implicit,
        };
        validateDependency(dependency, ctx);
        result.push(dependency);
    }

    return result;
};
