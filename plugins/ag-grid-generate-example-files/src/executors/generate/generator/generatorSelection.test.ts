import { DEFAULT_GENERATOR_SELECTION, NEW_GENERATOR_FRAMEWORKS, resolveGeneratorSelection } from './generatorSelection';
import { newFrameworkFilesGenerator } from './utils/frameworkFilesGenerator';

const allOld = {
    vanilla: 'old',
    typescript: 'old',
    reactFunctional: 'old',
    reactFunctionalTs: 'old',
    angular: 'old',
    vue3: 'old',
};

describe('resolveGeneratorSelection', () => {
    it('uses the default map when the variable is unset or empty', () => {
        expect(resolveGeneratorSelection(undefined)).toEqual(DEFAULT_GENERATOR_SELECTION);
        expect(resolveGeneratorSelection('')).toEqual(DEFAULT_GENERATOR_SELECTION);
    });

    it('selects every framework with a new generator for all', () => {
        expect(resolveGeneratorSelection('all')).toEqual({ ...allOld, typescript: 'new', vanilla: 'new' });
    });

    it('selects the old generator everywhere for none', () => {
        expect(resolveGeneratorSelection('none')).toEqual(allOld);
    });

    it('selects exactly the listed frameworks, leaving unlisted ones on the old generator', () => {
        expect(resolveGeneratorSelection('typescript')).toEqual({ ...allOld, typescript: 'new' });
        expect(resolveGeneratorSelection(' vanilla , typescript ')).toEqual({
            ...allOld,
            typescript: 'new',
            vanilla: 'new',
        });
    });

    it('rejects an unknown framework name', () => {
        expect(() => resolveGeneratorSelection('typescript,vue')).toThrow(/unknown framework 'vue'/);
    });

    it('lists exactly the frameworks with a new generator, and defaults only those to it', () => {
        expect([...NEW_GENERATOR_FRAMEWORKS].sort()).toEqual(Object.keys(newFrameworkFilesGenerator).sort());
        for (const [framework, kind] of Object.entries(DEFAULT_GENERATOR_SELECTION)) {
            expect(kind === 'old' || (NEW_GENERATOR_FRAMEWORKS as string[]).includes(framework)).toBe(true);
        }
    });

    it('rejects a framework that has no new generator', () => {
        expect(() => resolveGeneratorSelection('angular')).toThrow(/'angular' has no new generator/);
    });
});
