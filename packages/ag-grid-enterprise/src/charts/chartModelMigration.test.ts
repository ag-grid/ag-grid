import type { AgDropShadowOptions } from 'ag-charts-types';
import * as fs from 'fs';

import type { ChartModel } from 'ag-grid-community';

import { VERSION } from '../version';
import { heuristicVersionDetection, upgradeChartModel } from './chartModelMigration';

function loadChartModel(name: string): ChartModel {
    return JSON.parse(fs.readFileSync(`${__dirname}/test/chart-model-examples/${name}-chart-model.json`).toString());
}

function snapshotVersion(name: string): string {
    const hyphenIndex = name.indexOf('-');
    if (hyphenIndex >= 0) {
        return name.substring(0, hyphenIndex);
    }
    return name;
}

function nextVersions(): string[] {
    const versionParts = VERSION.split('.').map(Number);
    const result: string[] = [];

    for (let i = 0; i < 3; i++) {
        const newVersionParts: number[] = [];

        for (let v = 0; v < 3; v++) {
            if (v < i) {
                newVersionParts[v] = versionParts[v];
            } else if (v === i) {
                newVersionParts[v] = versionParts[v] + 1;
            } else {
                newVersionParts[v] = 0;
            }
        }

        result.push(newVersionParts.join('.'));
    }

    return result;
}

const NEXT_VERSIONS = nextVersions();

const CURRENT_VERSION = VERSION.includes('-beta') ? VERSION.replace(/-beta.*/, '') : VERSION;

describe('chartModelMigration', () => {
    const SNAPSHOT_CASES: Record<string, { detectedVersion?: string }> = {
        '22.1.0': {},
        '22.1.0-bar': {},
        '22.1.0-pie': {},
        '22.1.0-pie-callout': {},
        '22.1.0-scatter': {},
        '22.1.0-doughnut': {},
        '22.1.0-doughnut-callout': {},
        '23.0.0': {},
        '24.0.0': {},
        '25.0.0': {},
        '25.0.0-line': {},
        '26.0.0': {},
        '26.0.0-scatter': {},
        '26.1.0': {},
        '26.2.0': {},
        '27.0.0': {
            // Not enough markers to detect 27.0, overlap migrations are safe.
            detectedVersion: '26.2.0',
        },
        '28.0.0': {},
    };
    const SNAPSHOT_NAMES = Object.keys(SNAPSHOT_CASES);

    describe('upgradeChartModel', () => {
        it.each(SNAPSHOT_NAMES)('should upgrade %s successfully', (name) => {
            const chartModel = loadChartModel(name);

            const upgradedChartModel = upgradeChartModel(chartModel);
            delete upgradedChartModel.version; // Exercised in the next test-case.
            expect(upgradedChartModel).toMatchSnapshot();
        });

        it.each(SNAPSHOT_NAMES)(`should upgrade %s to ${CURRENT_VERSION}`, (name) => {
            const chartModel = loadChartModel(name);

            const upgradedChartModel = upgradeChartModel(chartModel);
            const isCurrentOrNextVersion = [CURRENT_VERSION, VERSION, ...NEXT_VERSIONS].includes(
                upgradedChartModel.version ?? ''
            );
            expect(isCurrentOrNextVersion).toEqual(true);
        });

        it(`should rename the legacy 'doughnut' chart type saved after 26.2.0 to 'donut'`, () => {
            const legacyChartModel: Omit<ChartModel, 'chartType'> & { chartType: string } = {
                version: '30.0.0',
                modelType: 'range',
                chartId: 'id-1',
                chartType: 'doughnut',
                cellRange: { rowStartIndex: null, rowEndIndex: null, columns: ['country', 'gold'] },
                chartThemeName: 'ag-default',
                chartOptions: { donut: {} },
                suppressChartRanges: false,
                unlinkChart: false,
            };

            const upgradedChartModel = upgradeChartModel(legacyChartModel as ChartModel);
            expect(upgradedChartModel.chartType).toEqual('donut');
        });
    });

    describe('shadow colour', () => {
        /** A shadow as saved before AG Charts removed the deprecated `color` in favour of `fill`. */
        function upgradeShadow(shadow: AgDropShadowOptions & { color?: string }) {
            const chartModel: ChartModel = {
                version: '36.3.0',
                modelType: 'range',
                chartId: 'id-1',
                chartType: 'groupedColumn',
                cellRange: { rowStartIndex: null, rowEndIndex: null, columns: [] },
                chartOptions: { bar: { series: { shadow } } },
            };

            return upgradeChartModel(chartModel).chartOptions.bar?.series?.shadow;
        }

        it('moves the deprecated colour to the fill', () => {
            expect(upgradeShadow({ enabled: true, color: 'red', blur: 5 })).toEqual({
                enabled: true,
                fill: 'red',
                blur: 5,
            });
        });

        it('keeps the fill and drops the colour when both are set', () => {
            expect(upgradeShadow({ color: 'red', fill: 'blue' })).toEqual({ fill: 'blue' });
        });
    });

    describe('heuristicVersionDetection', () => {
        it.each(SNAPSHOT_NAMES)(`should detect best approximate version for %s ChartModel`, (name: string) => {
            const { detectedVersion = snapshotVersion(name) } = SNAPSHOT_CASES[name] ?? {};
            const chartModel = loadChartModel(name);

            const version = heuristicVersionDetection(chartModel);
            expect(version).toBeDefined();
            expect(version).toEqual(detectedVersion);
        });
    });
});
