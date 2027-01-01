import type { InternalFramework } from './types';
import { FRAMEWORKS } from './types';

export type GeneratorKind = 'old' | 'new';
export type GeneratorSelection = Record<InternalFramework, GeneratorKind>;

export const GENERATOR_SELECTION_ENV = 'AG_EXAMPLE_GEN_NEW';

/** Frameworks the new, model-driven generator can produce. */
export const NEW_GENERATOR_FRAMEWORKS: InternalFramework[] = ['typescript', 'vanilla'];

export const DEFAULT_GENERATOR_SELECTION: GeneratorSelection = {
    vanilla: 'new',
    typescript: 'new',
    reactFunctional: 'old',
    reactFunctionalTs: 'old',
    angular: 'old',
    vue3: 'old',
};

/** Selects `kind` for the given frameworks and the old generator for every other one. */
export function selectGenerators(frameworks: InternalFramework[], kind: GeneratorKind): GeneratorSelection {
    return Object.fromEntries(
        FRAMEWORKS.map((framework) => [framework, frameworks.includes(framework) ? kind : 'old'])
    ) as GeneratorSelection;
}

/**
 * Resolves `AG_EXAMPLE_GEN_NEW`: unset uses the default map, `all` selects every framework with a
 * new generator, `none` selects none, and a comma-separated list selects exactly those frameworks.
 */
export function resolveGeneratorSelection(
    envValue: string | undefined = process.env[GENERATOR_SELECTION_ENV]
): GeneratorSelection {
    const value = envValue?.trim();
    if (!value) {
        return { ...DEFAULT_GENERATOR_SELECTION };
    }
    if (value === 'all') {
        return selectGenerators(NEW_GENERATOR_FRAMEWORKS, 'new');
    }
    if (value === 'none') {
        return selectGenerators([], 'new');
    }

    const listed = value
        .split(',')
        .map((name) => name.trim())
        .filter(Boolean);
    for (const name of listed) {
        if (!FRAMEWORKS.includes(name as InternalFramework)) {
            throw new Error(
                `${GENERATOR_SELECTION_ENV}: unknown framework '${name}'. Use all, none or a comma-separated list of: ${FRAMEWORKS.join(', ')}`
            );
        }
        if (!NEW_GENERATOR_FRAMEWORKS.includes(name as InternalFramework)) {
            throw new Error(
                `${GENERATOR_SELECTION_ENV}: '${name}' has no new generator yet. Frameworks with one: ${NEW_GENERATOR_FRAMEWORKS.join(', ')}`
            );
        }
    }
    return selectGenerators(listed as InternalFramework[], 'new');
}
