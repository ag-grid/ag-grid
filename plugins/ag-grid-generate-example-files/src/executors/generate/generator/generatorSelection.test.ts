import { DEFAULT_GENERATOR_SELECTION, resolveGeneratorSelection } from './generatorSelection';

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

    it('rejects a framework that has no new generator', () => {
        expect(() => resolveGeneratorSelection('angular')).toThrow(/'angular' has no new generator/);
    });
});
