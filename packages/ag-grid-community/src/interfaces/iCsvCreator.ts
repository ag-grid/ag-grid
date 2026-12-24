import type { ExportEventSource } from '../events';
import type { GridSerializingParams } from '../export/iGridSerializer';
import type { CsvExportParams } from './exportParams';

/** @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export interface InternalCsvExportParams extends CsvExportParams, Pick<GridSerializingParams, 'formatCellText'> {}

export interface ICsvCreator {
    getDataAsCsv(params?: CsvExportParams, skipDefaultParams?: boolean): string;
    exportDataAsCsv(params?: CsvExportParams, source?: ExportEventSource): Promise<void>;
}
