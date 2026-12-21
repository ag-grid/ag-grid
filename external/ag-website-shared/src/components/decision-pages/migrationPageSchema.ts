import { z } from 'astro/zod';

import { type DecisionPageSchemaOptions, createDecisionPageSchemaParts } from './decisionPageSchema';

/**
 * The content-collection schema for migration pages (`/migrate/{competitor}-to-{product}/`).
 * Strict, so a field the template does not render fails the build. Each mapping row's competitor
 * cell is a competitor claim and carries its source, like a comparison page's feature cell.
 */
export function createMigrationPageSchema(options: DecisionPageSchemaOptions) {
    const { base, claimSource } = createDecisionPageSchemaParts(options);

    const mappingCell = z.object({
        status: z.enum(['yes', 'limited', 'no']),
        plan: z.string().optional(),
        api: z.string(),
    });

    const code = z.object({
        language: z.enum(['tsx', 'ts', 'js', 'html']),
        code: z.string(),
    });

    return z
        .object({
            ...base,
            framework: z.enum(['javascript', 'react', 'angular', 'vue']),
            shortAnswer: z.string(),
            competitorFacts: z.object({ licence: z.string(), frameworks: z.string() }).optional(),
            steps: z.array(z.object({ title: z.string(), body: z.string() })).min(1),
            mapping: z.object({
                intro: z.string(),
                rows: z
                    .array(
                        z.object({
                            concept: z.string(),
                            docsUrl: z.string().optional(),
                            compareFeature: z.string().optional(),
                            competitor: mappingCell.extend(claimSource),
                            product: mappingCell,
                        })
                    )
                    .min(1),
            }),
            beforeAfter: z.object({
                competitor: code,
                product: code,
            }),
        })
        .strict();
}
