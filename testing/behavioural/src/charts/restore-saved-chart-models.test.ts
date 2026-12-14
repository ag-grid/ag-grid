import { AgChartsEnterpriseModule } from 'ag-charts-enterprise';
import { TestGridsManager, canvasPolyfill } from 'ag-test-utils';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

import type { ChartModel } from 'ag-grid-community';
import { ClientSideRowModelModule } from 'ag-grid-community';
import { CellSelectionModule, IntegratedChartsModule } from 'ag-grid-enterprise';

const CHART_MODEL_EXAMPLES_DIR = join(
    __dirname,
    '../../../../packages/ag-grid-enterprise/src/charts/test/chart-model-examples'
);
// Models saved before 33.0 still carry options AG Charts stopped accepting long ago, which no migration removes.
const FIRST_CHECKED_MAJOR_VERSION = 33;
const CHART_MODEL_EXAMPLES = readdirSync(CHART_MODEL_EXAMPLES_DIR).filter(
    (file) => file.endsWith('.json') && Number(file.split('.')[0]) >= FIRST_CHECKED_MAJOR_VERSION
);

/** Saved models must reach AG Charts migrated, so an option AG Charts removes needs a matching migration. */
describe('restoring chart models saved by earlier versions', () => {
    const gridsManager = new TestGridsManager({
        modules: [ClientSideRowModelModule, CellSelectionModule, IntegratedChartsModule.with(AgChartsEnterpriseModule)],
    });

    beforeAll(async () => {
        await canvasPolyfill.init();
    });
    afterAll(() => canvasPolyfill.reset());
    afterEach(() => {
        gridsManager.reset();
        vi.restoreAllMocks();
    });

    test.each(CHART_MODEL_EXAMPLES)('%s restores without an AG Charts unknown option warning', async (file) => {
        const model: ChartModel = JSON.parse(readFileSync(join(CHART_MODEL_EXAMPLES_DIR, file), 'utf8'));
        const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
        const api = await gridsManager.createGridAndWait('grid1', {
            columnDefs: [
                { field: 'country', chartDataType: 'category' },
                { field: 'sugar', chartDataType: 'series' },
                { field: 'fat', chartDataType: 'series' },
                { field: 'weight', chartDataType: 'series' },
            ],
            rowData: [
                { country: 'Ireland', sugar: 50, fat: 20, weight: 30 },
                { country: 'Spain', sugar: 30, fat: 40, weight: 60 },
                { country: 'UK', sugar: 40, fat: 30, weight: 50 },
                { country: 'France', sugar: 60, fat: 10, weight: 40 },
                { country: 'Germany', sugar: 20, fat: 50, weight: 70 },
            ],
            cellSelection: true,
            popupParent: document.body,
        });

        const chartRef = api.restoreChart(model)!;
        await chartRef.chart.waitForUpdate();

        const unknownOptions = warnSpy.mock.calls
            .map((args) => args.join(' '))
            .filter((message) => message.includes('Unknown option'));
        expect(unknownOptions).toEqual([]);
    });
});
