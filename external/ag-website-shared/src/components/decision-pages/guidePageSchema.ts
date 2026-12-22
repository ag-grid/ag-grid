import { z } from 'astro/zod';

import { type DecisionPageSchemaOptions, createDecisionPageSchemaParts } from './decisionPageSchema';
import { isGuideTableGroupRow } from './guideTable';

const tableBlock = z
    .object({
        type: z.literal('table'),
        columns: z.array(z.string()).min(2),
        rows: z.array(z.union([z.object({ cells: z.array(z.string()) }), z.object({ group: z.string() })])).min(1),
        rowHeaders: z.boolean().optional(),
        highlightColumn: z.number().int().nonnegative().optional(),
    })
    .superRefine(({ columns, rows, highlightColumn }, context) => {
        rows.forEach((row, index) => {
            if (!isGuideTableGroupRow(row) && row.cells.length !== columns.length) {
                context.addIssue({
                    code: z.ZodIssueCode.custom,
                    path: ['rows', index, 'cells'],
                    message: `Give each row one cell per column: ${columns.length}, not ${row.cells.length}`,
                });
            }
        });
        if (highlightColumn != null && highlightColumn >= columns.length) {
            context.addIssue({
                code: z.ZodIssueCode.custom,
                path: ['highlightColumn'],
                message: `highlightColumn ${highlightColumn} is past the table's last column`,
            });
        }
    });

const splitColumn = z.object({
    heading: z.string(),
    items: z.array(z.string()).min(1),
    highlight: z.boolean().optional(),
});

const block = z.union([
    z.object({ type: z.literal('answer'), body: z.string() }).strict(),
    z.object({ type: z.literal('text'), body: z.string() }).strict(),
    z.object({ type: z.literal('note'), body: z.string() }).strict(),
    z.object({ type: z.literal('subheading'), text: z.string() }).strict(),
    tableBlock,
    z
        .object({
            type: z.literal('list'),
            items: z.array(z.object({ title: z.string().optional(), body: z.string() }).strict()).min(1),
        })
        .strict(),
    z.object({ type: z.literal('split'), columns: z.tuple([splitColumn, splitColumn]) }).strict(),
    z
        .object({
            type: z.literal('code'),
            listings: z
                .array(z.object({ language: z.enum(['bash', 'tsx', 'ts', 'js', 'html']), code: z.string() }))
                .min(1),
        })
        .strict(),
]);

/**
 * The content-collection schema for guide pages: explainers, lists of tools and alternatives pages,
 * each an ordered list of sections built from blocks. Strict, so a field the template does not render
 * fails the build. Every fact the page states, about the product or another, is sourced in
 * `proseClaims`; a page about one competitor names it in `competitor`, for its structured data.
 */
export function createGuidePageSchema(options: DecisionPageSchemaOptions) {
    const { core, base, proseClaims } = createDecisionPageSchemaParts(options);

    return z
        .object({
            ...core,
            pageName: z.string(),
            heroMark: z.object({ first: z.string(), separator: z.string(), second: z.string().optional() }).strict(),
            competitor: base.competitor.optional(),
            sections: z
                .array(
                    z
                        .object({
                            id: z.string().regex(/^[a-z0-9-]+$/),
                            heading: z.string(),
                            eyebrow: z.string().optional(),
                            blocks: z.array(block).min(1),
                        })
                        .strict()
                )
                .min(1)
                .refine((sections) => new Set(sections.map(({ id }) => id)).size === sections.length, {
                    message: 'Give each section its own id',
                }),
            proseClaims: proseClaims('page'),
        })
        .strict();
}
