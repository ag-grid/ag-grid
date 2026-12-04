import type { InternalFramework } from '@ag-grid-types';
import { NPM_CDN } from '@constants';

import {
    ANGULAR_PRIMITIVES_SEPARATOR_PLACEHOLDER,
    DEVELOPMENT_FLAGS,
    FRAMEWORK_VERSION_PATTERN,
    FRAMEWORK_VERSION_PLACEHOLDER,
    getDefaultFrameworkVersion,
    getImportMap,
} from './getImportMap';

const FRAMEWORKS: InternalFramework[] = ['typescript', 'reactFunctional', 'reactFunctionalTs', 'angular', 'vue3'];

const EXAMPLE_VARIANTS = [
    { isEnterprise: false, isIntegratedCharts: false },
    { isEnterprise: true, isIntegratedCharts: false },
    { isEnterprise: false, isIntegratedCharts: true },
];

const isAgPackage = (specifier: string) => specifier.startsWith('ag-') || specifier.startsWith('@ag-grid-community/');

const getPackageName = (specifier: string) =>
    specifier
        .split('/')
        .slice(0, specifier.startsWith('@') ? 2 : 1)
        .join('/');

const getProductionImportMap = async (args: {
    internalFramework: InternalFramework;
    isEnterprise: boolean;
    isIntegratedCharts: boolean;
}) => {
    vi.stubEnv('PUBLIC_USE_PUBLISHED_PACKAGES', 'true');
    vi.stubEnv('PUBLIC_BASE_URL', '/AG-17103/');
    vi.stubEnv('PUBLIC_SITE_URL', 'https://testing.ag-grid.com');
    vi.resetModules();

    const { getImportMap: getProductionMap } = await import('./getImportMap');
    return getProductionMap(args);
};

describe('getImportMap', () => {
    describe.each(FRAMEWORKS)('%s', (internalFramework) => {
        test('resolves the grid, its stylesheets and the framework wrapper', () => {
            const importMap = getImportMap({ internalFramework, isEnterprise: false });

            expect(importMap['ag-grid-community']).toBeDefined();
            expect(importMap['ag-grid-community/styles/']).toMatch(/\/styles\/$/);
            expect(importMap['ag-grid-community/css/']).toMatch(/\/ag-grid-community(@[^/]+)?\/css\/$/);

            const wrapper = {
                typescript: undefined,
                vanilla: undefined,
                reactFunctional: 'ag-grid-react',
                reactFunctionalTs: 'ag-grid-react',
                angular: 'ag-grid-angular',
                vue3: 'ag-grid-vue3',
            }[internalFramework];

            if (wrapper) {
                expect(importMap[wrapper]).toBeDefined();
            }
        });
    });

    test('only includes the charts packages for enterprise examples', () => {
        const community = getImportMap({ internalFramework: 'typescript', isEnterprise: false });
        const enterprise = getImportMap({ internalFramework: 'typescript', isEnterprise: true });

        expect(community['ag-charts-community']).toBeUndefined();
        expect(enterprise['ag-charts-community']).toBeDefined();

        expect(community['ag-grid-enterprise']).toBeDefined();
    });

    describe('built against published packages', () => {
        afterEach(() => {
            vi.unstubAllEnvs();
            vi.resetModules();
        });

        describe.each(FRAMEWORKS)('%s', (internalFramework) => {
            test.each(EXAMPLE_VARIANTS)('resolves every AG package from the npm CDN (%o)', async (variant) => {
                const importMap = await getProductionImportMap({ internalFramework, ...variant });
                const agEntries = Object.entries(importMap).filter(([specifier]) => isAgPackage(specifier));

                expect(agEntries.length).toBeGreaterThan(0);
                for (const [specifier, url] of agEntries) {
                    const cdnPrefix = `${NPM_CDN}/${getPackageName(specifier)}@`;
                    expect(url.startsWith(cdnPrefix), `${specifier} -> ${url}`).toBe(true);
                }
            });

            test.each(EXAMPLE_VARIANTS)('resolves nothing from the site serving it (%o)', async (variant) => {
                const importMap = await getProductionImportMap({ internalFramework, ...variant });

                for (const [specifier, url] of Object.entries(importMap)) {
                    expect(url, specifier).toMatch(/^https:\/\//);
                    expect(url, specifier).not.toMatch(/^https:\/\/[^/]+:\d+/);
                    expect(url, specifier).not.toContain('localhost');
                    expect(url, specifier).not.toContain('ag-grid.com');
                    expect(url, specifier).not.toContain('AG-17103');
                }
            });
        });

        test('is what makes the AG packages resolve to the CDN', async () => {
            const local = getImportMap({ internalFramework: 'typescript', isEnterprise: true });

            expect(local['ag-grid-community']).not.toContain(NPM_CDN);
        });
    });

    describe('framework version', () => {
        const frameworkEntry: Partial<Record<InternalFramework, string>> = {
            reactFunctionalTs: 'react',
            angular: '@angular/core',
            vue3: 'vue',
        };

        test.each(Object.entries(frameworkEntry))('%s resolves the pinned version by default', (framework, entry) => {
            const importMap = getImportMap({
                internalFramework: framework as InternalFramework,
                isEnterprise: false,
            });

            expect(importMap[entry]).toContain(`@${getDefaultFrameworkVersion(framework as InternalFramework)}`);
        });

        test.each(Object.entries(frameworkEntry))('%s resolves the requested version', (framework, entry) => {
            const importMap = getImportMap({
                internalFramework: framework as InternalFramework,
                isEnterprise: false,
                frameworkVersion: '1.2.3',
            });

            expect(importMap[entry]).toContain('@1.2.3');
        });

        test('overriding the version leaves the companion packages pinned', () => {
            const importMap = getImportMap({
                internalFramework: 'angular',
                isEnterprise: false,
                frameworkVersion: '1.2.3',
            });

            expect(importMap['rxjs']).not.toContain('@1.2.3');
            expect(importMap['tslib']).not.toContain('@1.2.3');
        });

        test.each([
            ['21.0.0', 'primitives-di.mjs'],
            ['20.3.0', 'primitives/di.mjs'],
            [FRAMEWORK_VERSION_PLACEHOLDER, `primitives${ANGULAR_PRIMITIVES_SEPARATOR_PLACEHOLDER}di.mjs`],
        ])('Angular %s resolves the core primitives from %s', (frameworkVersion, entryPoint) => {
            const importMap = getImportMap({ internalFramework: 'angular', isEnterprise: false, frameworkVersion });

            expect(importMap['@angular/core/primitives/di']).toBe(
                `${NPM_CDN}/@angular/core@${frameworkVersion}/fesm2022/${entryPoint}`
            );
        });

        test('the frameworkless examples have no framework version', () => {
            expect(getDefaultFrameworkVersion('typescript')).toBeUndefined();
            expect(getDefaultFrameworkVersion('vanilla')).toBeUndefined();
        });

        test.each(['19.2.1', '18.3.1', '20.0.0-next.7', '3.5.17+build.1', '1.2.3-rc.1+build.2'])(
            '%s is a valid version',
            (version) => {
                expect(FRAMEWORK_VERSION_PATTERN.test(version)).toBe(true);
            }
        );

        test('rejects a long near-miss without the match itself becoming expensive', () => {
            const start = performance.now();

            expect(FRAMEWORK_VERSION_PATTERN.test(`1.2.3-${'a-'.repeat(2000)}!`)).toBe(false);

            expect(performance.now() - start).toBeLessThan(100);
        });

        test.each(['19', '19.2', 'latest', '../evil', '19.2.1/../evil', 'https://example.com'])(
            '%s is not a valid version',
            (version) => {
                expect(FRAMEWORK_VERSION_PATTERN.test(version)).toBe(false);
            }
        );
    });

    describe('framework build', () => {
        test('React resolves its production build by default and its development build on request', () => {
            const production = getImportMap({ internalFramework: 'reactFunctionalTs', isEnterprise: false });
            const development = getImportMap({
                internalFramework: 'reactFunctionalTs',
                isEnterprise: false,
                dev: DEVELOPMENT_FLAGS,
            });

            expect(production['react']).not.toContain('dev');
            expect(production['react-dom']).not.toContain('dev');

            expect(development['react']).toBe(
                `https://esm.sh/react@${getDefaultFrameworkVersion('reactFunctionalTs')}?dev`
            );
            expect(development['react/']).toContain('&dev/');
            expect(development['react-dom']).toContain('?external=react&dev');
            expect(development['react-dom/']).toContain('&external=react&dev/');
        });

        test('Vue resolves its production build by default and its development build on request', () => {
            const version = getDefaultFrameworkVersion('vue3');
            const production = getImportMap({ internalFramework: 'vue3', isEnterprise: false });
            const development = getImportMap({
                internalFramework: 'vue3',
                isEnterprise: false,
                dev: DEVELOPMENT_FLAGS,
            });

            expect(production['vue']).toBe(`https://cdn.jsdelivr.net/npm/vue@${version}/dist/vue.esm-browser.prod.js`);
            expect(development['vue']).toBe(`https://cdn.jsdelivr.net/npm/vue@${version}/dist/vue.esm-browser.js`);
        });

        test('Angular resolves the same entries either way, having no separate development build', () => {
            expect(getImportMap({ internalFramework: 'angular', isEnterprise: false, dev: DEVELOPMENT_FLAGS })).toEqual(
                getImportMap({ internalFramework: 'angular', isEnterprise: false })
            );
        });
    });
});
