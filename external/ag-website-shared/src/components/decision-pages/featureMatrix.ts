import type {
    EditionFeatureGroup,
    FeatureCell,
    FeatureGroup,
    MigrationMappingCell,
    MigrationMappingRow,
} from './types';

/**
 * A two-column feature table, as `FeatureMatrix` and its markdown twin render it: the product against
 * a competitor, the product's Community edition against its Enterprise edition, or a migration page's
 * competitor API against the product's.
 */
export interface FeatureMatrixGroup {
    /** The group's heading row; a table of one unnamed group has none. */
    name?: string;
    rows: Array<{
        feature: string;
        docsUrl?: string;
        cells: [FeatureCell, FeatureCell];
    }>;
}

export const competitorFeatureMatrix = (groups: FeatureGroup[]): FeatureMatrixGroup[] =>
    groups.map(({ name, rows }) => ({
        name,
        rows: rows.map(({ feature, docsUrl, product, competitor }) => ({
            feature,
            docsUrl,
            cells: [product, competitor],
        })),
    }));

export const editionFeatureMatrix = (groups: EditionFeatureGroup[]): FeatureMatrixGroup[] =>
    groups.map(({ name, rows }) => ({
        name,
        rows: rows.map(({ feature, docsUrl, community, enterprise }) => ({
            feature,
            docsUrl,
            cells: [community, enterprise],
        })),
    }));

const mappingCell = ({ status, plan, api }: MigrationMappingCell): FeatureCell => ({ status, plan, detail: api });

/** A migration page's API mapping, competitor first, as one unnamed group. */
export const migrationFeatureMatrix = (rows: MigrationMappingRow[]): FeatureMatrixGroup[] => [
    {
        rows: rows.map(({ concept, docsUrl, competitor, product }) => ({
            feature: concept,
            docsUrl,
            cells: [mappingCell(competitor), mappingCell(product)],
        })),
    },
];
