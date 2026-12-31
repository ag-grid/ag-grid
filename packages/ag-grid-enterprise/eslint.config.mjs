import agStackImports from '../../eslint-rules/agstack-imports.mjs';
import noMismatchedGenericArgs from '../../eslint-rules/no-mismatched-generic-args.mjs';
import rootESLint, { sonarjsConfig } from '../../eslint.config.mjs';

export default [
    ...rootESLint,
    ...sonarjsConfig,
    {
        plugins: {
            ag: {
                rules: {
                    'agstack-imports': agStackImports,
                    'no-mismatched-generic-args': noMismatchedGenericArgs,
                },
            },
        },
        languageOptions: {
            parserOptions: {
                // NOTE: Loading tsconfig.json references does not work, so
                // loading explicitly here
                project: ['./tsconfig.lib.json', 'tsconfig.umd.json', './tsconfig.spec.json'],
                tsconfigRootDir: import.meta.dirname,
            },
        },
        rules: {
            'ag/no-mismatched-generic-args': 'error',
            'no-fallthrough': 'error',
            'no-case-declarations': 'error',
            'no-prototype-builtins': 'error',
            'no-unexpected-multiline': 'error',
            'no-useless-escape': 'error',
            'prefer-spread': 'error',
            'no-irregular-whitespace': 'error',
            'prefer-const': ['error', { destructuring: 'all' }],
            'prefer-rest-params': 'error',
            '@typescript-eslint/no-unused-vars': 'error',
            '@typescript-eslint/no-var-requires': 'error',
            '@typescript-eslint/prefer-as-const': 'error',
            '@typescript-eslint/prefer-optional-chain': 'error',
            '@typescript-eslint/ban-ts-comment': 'error',
            '@typescript-eslint/prefer-readonly': 'error',
            '@typescript-eslint/no-non-null-asserted-optional-chain': 'error',
            '@typescript-eslint/no-unnecessary-type-constraint': 'error',
            '@typescript-eslint/prefer-function-type': 'error',
            // '@typescript-eslint/no-unnecessary-type-assertion': 'error', rule fails on CI
            '@typescript-eslint/no-this-alias': 'off',
            '@typescript-eslint/no-for-in-array': 'error',
            '@typescript-eslint/no-floating-promises': 'error',
            '@typescript-eslint/prefer-regexp-exec': 'error',
            '@typescript-eslint/no-unnecessary-boolean-literal-compare': 'error',
            '@typescript-eslint/prefer-nullish-coalescing': ['error', { ignorePrimitives: true }],
            'no-restricted-properties': [
                'error',
                { property: 'innerText', message: 'Prefer textContent where possible.' },
                { property: 'innerHTML', message: 'Prefer textContent where possible.' },
                {
                    object: 'Object',
                    property: 'entries',
                    message: 'Prefer Object.keys() to Object.entries() for performance reasons.',
                },
                {
                    object: 'document',
                    property: 'createElement',
                    message:
                        'Prefer the _createElement helper from ag-grid-community (or _createAgElement from ag-stack in agStack) over document.createElement.',
                },
            ],
            'no-restricted-syntax': [
                'error',
                'ForInStatement',
                {
                    selector: 'Literal[value=/^&(w*);$/i]',
                    message:
                        "Prefer unicode characters as they don't have to be parsed into HTML to display correctly.",
                },
                {
                    selector: 'ImportDeclaration[specifiers.length = 0][source.value=ag-grid-community]',
                    message:
                        'Empty imports are not allowed. i.e import "ag-grid-community"; as it will cause warnings about being sideEffect free',
                },
                {
                    selector: 'PropertyDefinition[static=true]',
                    message: 'Static class properties prevent tree-shaking. Use an alternative if possible.',
                },
                {
                    selector:
                        "MemberExpression[property.name='studio']:matches([object.name='beans'], [object.property.name='beans'])",
                    message:
                        'Gate behaviour on an internal feature flag with `_isInternalFeatureFlagEnabled` rather than on running inside AG Studio.',
                },
            ],
            'no-restricted-imports': [
                'error',
                {
                    name: 'ag-charts-community',
                    message: 'There should be no direct imports of ag-charts-community',
                },
                {
                    name: 'ag-charts-core',
                    message: 'There should be no direct imports of ag-charts-core',
                },
                {
                    name: 'ag-charts-enterprise',
                    message: 'There should be no direct imports of ag-charts-enterprise',
                },
                {
                    name: 'ag-grid-enterprise',
                    message: 'There should be no imports of ag-grid-enterprise, use relative imports instead',
                },
            ],

            'no-console': 'error',

            'sonarjs/use-type-alias': 0,
            'sonarjs/no-nested-template-literals': 0,
            'unicorn/prefer-modern-dom-apis': 'error',
        },
    },
    {
        files: ['src/agStack/**/*.ts'],
        rules: {
            'ag/agstack-imports': 'error',
        },
    },
    {
        // Test files are exempt from the runtime-focused restrictions above.
        files: ['**/*.test.ts', '**/*.test.tsx'],
        rules: {
            'no-restricted-properties': 'off',
        },
    },
    {
        ignores: [
            'webpack.config.js',
            'jest.*.js',
            'eslint.config.mjs',
            'test-utils/mock.ts',
            'e2e/',
            'playwright.config.ts',
            'esbuildBuild.cjs',
            'vitest.umd.config.ts',
        ],
    },
];
