import type { GenerateExamplesResult } from '../generate-all/executor';
import type { GeneratorKind } from '../generate/generator/generatorSelection';
import type { InternalFramework } from '../generate/generator/types';

/**
 * Throws unless every compared framework of every example was produced by the `expected` generator,
 * or was legitimately not generated (excluded by `supportedFrameworks`, or copied from `provided/`).
 * A framework with no record means no generator ran for it, so its comparison would prove nothing.
 */
export function assertGeneratorsUsed(
    result: GenerateExamplesResult,
    frameworks: InternalFramework[],
    expected: GeneratorKind
) {
    if (result.failures.length > 0) {
        throw new Error(`${expected} generation failed:\n  ${result.failures.slice(0, 20).join('\n  ')}`);
    }
    for (const [example, used] of Object.entries(result.generators)) {
        for (const framework of frameworks) {
            const source = used[framework];
            if (source !== expected && source !== 'excluded' && source !== 'provided') {
                throw new Error(
                    `The ${expected} run produced ${framework} for ${example} with ${source ?? 'no recorded generator'}`
                );
            }
        }
    }
}
