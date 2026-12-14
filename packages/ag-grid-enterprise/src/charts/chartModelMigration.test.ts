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
        '36.2.0': {},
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

    describe('chart theme name', () => {
        function upgradeThemeName(chartThemeName: string) {
            const chartModel: ChartModel = {
                version: '36.3.0',
                modelType: 'range',
                chartId: 'id-1',
                chartType: 'groupedColumn',
                cellRange: { rowStartIndex: null, rowEndIndex: null, columns: [] },
                chartThemeName,
                chartOptions: {},
            };

            return upgradeChartModel(chartModel).chartThemeName;
        }

        it.each([
            ['ag-accessible', 'ag-opal'],
            ['ag-accessible-dark', 'ag-opal-dark'],
            ['ag-accessible-financial', 'ag-opal-financial'],
            ['ag-accessible-financial-dark', 'ag-opal-financial-dark'],
        ])('renames the stock theme %s to %s', (oldName, newName) => {
            expect(upgradeThemeName(oldName)).toEqual(newName);
        });

        it('keeps other theme names', () => {
            expect(upgradeThemeName('ag-vivid-dark')).toEqual('ag-vivid-dark');
            expect(upgradeThemeName('my-custom')).toEqual('my-custom');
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

    describe('item padding', () => {
        /** Overrides as saved before AG Charts renamed the treemap tile and sunburst `padding` to `itemPadding`. */
        function upgradeOverrides(chartType: 'treemap' | 'sunburst', chartOptions: Record<string, any>) {
            const chartModel = {
                version: '36.3.0',
                modelType: 'range',
                chartId: 'id-1',
                chartType,
                cellRange: { rowStartIndex: null, rowEndIndex: null, columns: [] },
                chartOptions,
            } as ChartModel;

            return upgradeChartModel(chartModel).chartOptions as Record<string, any>;
        }

        it('moves the treemap tile padding to itemPadding', () => {
            expect(upgradeOverrides('treemap', { treemap: { series: { tile: { padding: 6, gap: 2 } } } })).toEqual({
                treemap: { series: { tile: { itemPadding: 6, gap: 2 } } },
            });
        });

        it('keeps the treemap tile itemPadding and drops the padding when both are set', () => {
            expect(
                upgradeOverrides('treemap', { treemap: { series: { tile: { padding: 6, itemPadding: 3 } } } })
            ).toEqual({ treemap: { series: { tile: { itemPadding: 3 } } } });
        });

        it('leaves the treemap group padding alone', () => {
            expect(upgradeOverrides('treemap', { treemap: { series: { group: { padding: 4 } } } })).toEqual({
                treemap: { series: { group: { padding: 4 } } },
            });
        });

        it('moves the sunburst padding to itemPadding', () => {
            expect(upgradeOverrides('sunburst', { sunburst: { series: { padding: 5 } } })).toEqual({
                sunburst: { series: { itemPadding: 5 } },
            });
        });
    });

    describe('axis label auto-rotate', () => {
        /** Axis overrides as saved before AG Charts replaced `autoRotate` and `autoRotateAngle` with `rotation`. */
        function upgradeAxes(axes: Record<string, any>) {
            const chartModel = {
                version: '36.3.0',
                modelType: 'range',
                chartId: 'id-1',
                chartType: 'groupedColumn',
                cellRange: { rowStartIndex: null, rowEndIndex: null, columns: [] },
                chartOptions: { bar: { axes } },
            } as ChartModel;

            return (upgradeChartModel(chartModel).chartOptions.bar as any)?.axes;
        }

        it('turns auto-rotate on into a rotation list', () => {
            expect(upgradeAxes({ category: { label: { autoRotate: true, fontSize: 10 } } })).toEqual({
                category: { label: { rotation: [0, 335], fontSize: 10 } },
            });
        });

        it('carries the auto-rotate angle into the rotation list', () => {
            expect(upgradeAxes({ number: { label: { autoRotate: true, autoRotateAngle: 45 } } })).toEqual({
                number: { label: { rotation: [0, 45] } },
            });
        });

        it('turns auto-rotate off into no rotation', () => {
            expect(upgradeAxes({ category: { label: { autoRotate: false } } })).toEqual({
                category: { label: { rotation: 0 } },
            });
        });

        it('keeps a fixed rotation, which took precedence over auto-rotate', () => {
            expect(upgradeAxes({ category: { label: { autoRotate: true, rotation: 90 } } })).toEqual({
                category: { label: { rotation: 90 } },
            });
        });

        it('migrates position overrides against the axis-wide label they inherit from', () => {
            expect(
                upgradeAxes({
                    category: {
                        label: { autoRotate: true },
                        bottom: { label: { autoRotate: false } },
                        top: { label: { autoRotate: false, rotation: 30 } },
                    },
                    number: {
                        label: { rotation: 15 },
                        left: { label: { autoRotate: true } },
                    },
                })
            ).toEqual({
                category: {
                    label: { rotation: [0, 335] },
                    bottom: { label: { rotation: 0 } },
                    top: { label: { rotation: 30 } },
                },
                number: {
                    label: { rotation: 15 },
                    left: { label: {} },
                },
            });
        });

        it('carries the axis-wide auto-rotate angle into position overrides', () => {
            expect(
                upgradeAxes({
                    category: {
                        label: { autoRotate: true, autoRotateAngle: 45 },
                        bottom: { label: { autoRotate: true } },
                    },
                })
            ).toEqual({
                category: {
                    label: { rotation: [0, 45] },
                    bottom: { label: { rotation: [0, 45] } },
                },
            });
        });

        it('leaves labels without auto-rotate options alone', () => {
            const axes = { category: { label: { rotation: [0, 90] } }, number: { title: { enabled: true } } };
            expect(upgradeAxes(axes)).toEqual(axes);
        });
    });

    describe('axis line width', () => {
        /** Axis overrides as saved before AG Charts replaced the axis line `width` with `strokeWidth`. */
        function upgradeAxes(axes: Record<string, any>) {
            const chartModel = {
                version: '36.2.0',
                modelType: 'range',
                chartId: 'id-1',
                chartType: 'groupedColumn',
                cellRange: { rowStartIndex: null, rowEndIndex: null, columns: [] },
                chartOptions: { bar: { axes } },
            } as ChartModel;

            return (upgradeChartModel(chartModel).chartOptions.bar as any)?.axes;
        }

        it('moves the width to strokeWidth on the axis and its position overrides', () => {
            expect(
                upgradeAxes({
                    category: {
                        line: { width: 2 },
                        bottom: { line: { enabled: true, width: 8, stroke: 'red' } },
                        top: { line: { enabled: true, width: 8 } },
                    },
                    number: { left: { line: { width: 0 } }, right: { line: { width: 0 } } },
                })
            ).toEqual({
                category: {
                    line: { strokeWidth: 2 },
                    bottom: { line: { enabled: true, strokeWidth: 8, stroke: 'red' } },
                    top: { line: { enabled: true, strokeWidth: 8 } },
                },
                number: { left: { line: { strokeWidth: 0 } }, right: { line: { strokeWidth: 0 } } },
            });
        });

        it('keeps the strokeWidth and drops the width when both are set', () => {
            expect(
                upgradeAxes({
                    category: {
                        line: { width: 2, strokeWidth: 3 },
                        bottom: { line: { width: 8, strokeWidth: 5 } },
                    },
                })
            ).toEqual({
                category: {
                    line: { strokeWidth: 3 },
                    bottom: { line: { strokeWidth: 5 } },
                },
            });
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
