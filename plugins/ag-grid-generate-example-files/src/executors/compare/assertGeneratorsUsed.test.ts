import type { GeneratorsUsed } from '../generate/executor';
import { assertGeneratorsUsed } from './assertGeneratorsUsed';

const run = (generators: Record<string, GeneratorsUsed>, failures: string[] = []) => ({ failures, generators });

describe('assertGeneratorsUsed', () => {
    it('accepts the expected generator, and excluded or provided frameworks', () => {
        const result = run({
            generated: { typescript: 'old', vanilla: 'old' },
            excludedVanilla: { typescript: 'old', vanilla: 'excluded' },
            providedVanilla: { typescript: 'old', vanilla: 'provided' },
        });
        expect(() => assertGeneratorsUsed(result, ['typescript', 'vanilla'], 'old')).not.toThrow();

        const nothingGenerated = run({ providedVanilla: { vanilla: 'provided' } });
        expect(() => assertGeneratorsUsed(nothingGenerated, ['vanilla'], 'new')).not.toThrow();
    });

    it('rejects a framework produced by the other generator', () => {
        const result = run({ a: { typescript: 'new', vanilla: 'old' } });

        expect(() => assertGeneratorsUsed(result, ['typescript', 'vanilla'], 'new')).toThrow(
            'The new run produced vanilla for a with old'
        );
    });

    it('rejects a framework with no recorded generator', () => {
        const result = run({ a: { typescript: 'new' }, unreported: {} });

        expect(() => assertGeneratorsUsed(result, ['typescript'], 'new')).toThrow(
            'The new run produced typescript for unreported with no recorded generator'
        );
    });

    it('rejects a run with generation failures', () => {
        const result = run({}, ['a: boom']);

        expect(() => assertGeneratorsUsed(result, ['typescript'], 'new')).toThrow('new generation failed:\n  a: boom');
    });
});
