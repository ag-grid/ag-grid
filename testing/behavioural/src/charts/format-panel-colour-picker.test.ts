import { waitFor } from '@testing-library/dom';
import '@testing-library/jest-dom/vitest';
import { userEvent } from '@testing-library/user-event';
import { AgChartsEnterpriseModule } from 'ag-charts-enterprise';
import { TestGridsManager, canvasPolyfill } from 'ag-test-utils';

import { ClientSideRowModelModule } from 'ag-grid-community';
import { CellSelectionModule, IntegratedChartsModule } from 'ag-grid-enterprise';

const modules = [ClientSideRowModelModule, CellSelectionModule, IntegratedChartsModule.with(AgChartsEnterpriseModule)];

/**
 * The format panel's colour picker, its panel and its hex input parse and print colours with the
 * Grid's own colour utility. These tests pin what a user sees: the upper-case hex label, the input
 * mirroring it, and the validity message for text that is not a colour.
 */
describe('chart format panel colour picker', () => {
    const gridsManager = new TestGridsManager({ modules });

    beforeAll(async () => {
        await canvasPolyfill.init();
    });
    afterAll(() => canvasPolyfill.reset());
    afterEach(() => {
        vi.restoreAllMocks();
        gridsManager.reset();
    });

    async function openFirstColourPicker(manager: TestGridsManager) {
        const api = await manager.createGridAndWait('grid1', {
            columnDefs: [
                { field: 'country', chartDataType: 'category' },
                { field: 'gold', chartDataType: 'series' },
            ],
            rowData: [
                { country: 'Russia', gold: 3 },
                { country: 'USA', gold: 4 },
            ],
            cellSelection: true,
            popupParent: document.body,
        });
        const chartRef = api.createRangeChart({
            cellRange: { columns: ['country', 'gold'] },
            chartType: 'groupedColumn',
        })!;
        await chartRef.chart.waitForUpdate();

        api.openChartToolPanel({ chartId: chartRef.chartId, panel: 'format' });
        await chartRef.chart.waitForUpdate();

        const picker = await waitFor(() => {
            const el = document.querySelector<HTMLElement>('.ag-color-picker');
            expect(el).not.toBeNull();
            return el!;
        });
        const label = picker.querySelector<HTMLElement>('.ag-color-picker-value')!;
        return { picker, label };
    }

    const triggerOf = (picker: Element) => picker.querySelector<HTMLElement>('.ag-picker-field-wrapper')!;

    async function openColourDialog(picker: HTMLElement) {
        triggerOf(picker).dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
        const dialog = await waitFor(() => {
            const el = document.querySelector<HTMLElement>('.ag-color-dialog');
            expect(el).not.toBeNull();
            return el!;
        });
        return {
            dialog,
            area: dialog.querySelector<HTMLElement>('.ag-spectrum-color')!,
            hue: dialog.querySelector<HTMLElement>('.ag-spectrum-hue .ag-spectrum-slider')!,
            alpha: dialog.querySelector<HTMLElement>('.ag-spectrum-alpha .ag-spectrum-slider')!,
            input: dialog.querySelector<HTMLInputElement>('.ag-color-panel input')!,
        };
    }

    function typeColour(input: HTMLInputElement, value: string) {
        input.value = value;
        input.dispatchEvent(new Event('input', { bubbles: true }));
    }

    // These leave the colour as they found it, so they share one chart and tool panel, the costly part.
    describe('on one format panel', () => {
        const panelManager = new TestGridsManager({ modules });
        let picker: HTMLElement;
        let label: HTMLElement;

        beforeAll(async () => {
            ({ picker, label } = await openFirstColourPicker(panelManager));
        });
        afterEach(async () => {
            if (document.querySelector('.ag-color-dialog')) {
                await userEvent.setup().keyboard('{Escape}');
                await waitFor(() => expect(document.querySelector('.ag-color-dialog')).toBeNull());
            }
        });
        afterAll(() => panelManager.reset());

        test('every colour picker trigger is a button that opens a dialog, named by its visible label', () => {
            const pickers = Array.from(document.querySelectorAll<HTMLElement>('.ag-color-picker'));
            expect(pickers.length).toBeGreaterThan(0);

            for (const picker of pickers) {
                const trigger = triggerOf(picker);
                const labelText = picker.querySelector<HTMLElement>('.ag-label')!.textContent!.trim();
                expect(trigger).toHaveAttribute('role', 'button');
                expect(trigger).toHaveAttribute('aria-haspopup', 'dialog');
                expect(trigger).toHaveAttribute('aria-expanded', 'false');
                expect(trigger).toHaveAccessibleName(labelText);
            }
        });

        test('select pickers in the format panel stay comboboxes', async () => {
            const selectTrigger = await waitFor(() => {
                const el = document.querySelector<HTMLElement>('.ag-select .ag-picker-field-wrapper');
                expect(el).not.toBeNull();
                return el!;
            });

            expect(selectTrigger).toHaveAttribute('role', 'combobox');
            expect(selectTrigger).not.toHaveAttribute('aria-haspopup', 'dialog');
        });

        test('aria-expanded follows the colour dialog opening with Enter and closing with Escape', async () => {
            const trigger = triggerOf(picker);
            const user = userEvent.setup();

            trigger.focus();
            await user.keyboard('{Enter}');
            const dialog = await waitFor(() => {
                const el = document.querySelector<HTMLElement>('.ag-color-dialog');
                expect(el).not.toBeNull();
                return el!;
            });
            expect(trigger).toHaveAttribute('aria-expanded', 'true');
            expect(dialog.closest('[role="dialog"]') ?? dialog.querySelector('[role="dialog"]')).not.toBeNull();

            await user.keyboard('{Escape}');
            await waitFor(() => expect(trigger).toHaveAttribute('aria-expanded', 'false'));
        });

        test('the picker label is the colour as upper-case hex', () => {
            expect(label.textContent).toMatch(/^#[0-9A-F]{6}([0-9A-F]{2})?$/);
        });

        test('text that is not a colour marks the input invalid and leaves the picker unchanged', async () => {
            const initialHex = label.textContent;
            const input = (await openColourDialog(picker)).input;

            typeColour(input, '#ggg');

            expect(input.validationMessage).toBe('Color value is invalid');
            expect(label.textContent).toBe(initialHex);
        });

        describe('dialog accessibility', () => {
            test('the dialog is named after the picker label', async () => {
                const dialog = (await openColourDialog(picker)).dialog;
                const pickerLabel = picker.querySelector('.ag-label')!.textContent!.trim();

                expect(pickerLabel).toBe('Color');
                expect(dialog.getAttribute('aria-label')).toBe(pickerLabel);
            });

            test('the colour area and both sliders are named sliders with a range', async () => {
                const { area, hue, alpha } = await openColourDialog(picker);

                for (const [el, name, max] of [
                    [area, 'Saturation and Brightness', '100'],
                    [hue, 'Hue', '360'],
                    [alpha, 'Opacity', '100'],
                ] as const) {
                    expect(el.getAttribute('role')).toBe('slider');
                    expect(el.getAttribute('aria-label')).toBe(name);
                    expect(el.getAttribute('aria-valuemin')).toBe('0');
                    expect(el.getAttribute('aria-valuemax')).toBe(max);
                    expect(el.getAttribute('aria-valuenow')).toMatch(/^\d+$/);
                }
                expect(area.getAttribute('aria-valuetext')).toMatch(/^Saturation \d+%, Brightness \d+%$/);
            });

            test('the hex input is named', async () => {
                const input = (await openColourDialog(picker)).input;

                expect(input.getAttribute('aria-label')).toBe('Hex Color');
                expect(input.hasAttribute('aria-labelledby')).toBe(false);
            });
        });
    });

    describe('changing the colour', () => {
        test('the panel input mirrors the label, and typing a colour updates the picker', async () => {
            const { picker, label } = await openFirstColourPicker(gridsManager);
            const initialHex = label.textContent;
            const input = (await openColourDialog(picker)).input;

            expect(input.value).toBe(initialHex);

            typeColour(input, 'rgba(255, 0, 0, 0.5)');

            expect(input.validationMessage).toBe('');
            expect(label.textContent).toBe('#FF000080');
        });

        test('recently picked colours are listed as swatches that apply their colour when clicked', async () => {
            const { picker, label } = await openFirstColourPicker(gridsManager);
            const user = userEvent.setup();
            const pickColour = async (colour: string) => {
                typeColour((await openColourDialog(picker)).input, colour);
                await user.keyboard('{Escape}');
                await waitFor(() => expect(document.querySelector('.ag-color-dialog')).toBeNull());
            };
            await pickColour('rgba(255, 0, 0, 1)');
            await pickColour('rgba(0, 0, 255, 1)');

            const { dialog } = await openColourDialog(picker);
            const recentColors = dialog.querySelector<HTMLElement>('.ag-recent-colors')!;
            const swatches = Array.from(recentColors.children) as HTMLElement[];

            expect(recentColors.childNodes.length).toBe(swatches.length);
            expect(swatches.slice(0, 2).map((s) => s.getAttribute('recent-color'))).toEqual([
                'rgb(0, 0, 255)',
                'rgb(255, 0, 0)',
            ]);
            swatches.forEach((swatch, index) => {
                expect(swatch).toHaveClass('ag-recent-color');
                expect(swatch.id).toBe(String(index));
                expect(swatch).toHaveAttribute('tabindex', '0');
                expect(swatch.style.width).toBe('15px');
                expect(swatch.style.height).toBe('15px');
            });
            expect(swatches[0].style.backgroundColor).toBe('rgb(0, 0, 255)');

            swatches[1].dispatchEvent(new MouseEvent('click', { bubbles: true }));

            expect(label.textContent).toBe('#FF0000');
        });

        test('the slider values follow the colour', async () => {
            const picker = (await openFirstColourPicker(gridsManager)).picker;
            const { area, hue, alpha, input } = await openColourDialog(picker);

            typeColour(input, 'rgba(255, 0, 0, 0.5)');

            expect(area.getAttribute('aria-valuenow')).toBe('100');
            expect(area.getAttribute('aria-valuetext')).toBe('Saturation 100%, Brightness 100%');
            expect(hue.getAttribute('aria-valuenow')).toBe('0');
            expect(alpha.getAttribute('aria-valuenow')).toBe('50');

            typeColour(input, '#00008080');

            expect(area.getAttribute('aria-valuetext')).toBe('Saturation 100%, Brightness 50%');
            expect(hue.getAttribute('aria-valuenow')).toBe('240');
        });

        test('arrow keys update the slider values', async () => {
            const originalRect = Element.prototype.getBoundingClientRect;
            vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
                if (this.classList.contains('ag-spectrum-tool')) {
                    return { left: 0, right: 200, top: 0, bottom: 10, width: 200, height: 10, x: 0, y: 0 } as DOMRect;
                }
                if (this.classList.contains('ag-spectrum-val')) {
                    return { left: 0, right: 200, top: 0, bottom: 100, width: 200, height: 100, x: 0, y: 0 } as DOMRect;
                }
                return originalRect.call(this);
            });
            const picker = (await openFirstColourPicker(gridsManager)).picker;
            const { area, hue, alpha, input } = await openColourDialog(picker);
            typeColour(input, '#40408080');

            const valueNow = (el: HTMLElement) => Number(el.getAttribute('aria-valuenow'));
            const brightness = () => Number(/Brightness (\d+)%/.exec(area.getAttribute('aria-valuetext')!)![1]);
            const press = (el: HTMLElement, key: string) =>
                el.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));

            const saturationBefore = valueNow(area);
            press(area, 'ArrowRight');
            expect(valueNow(area)).toBeGreaterThan(saturationBefore);

            const brightnessBefore = brightness();
            press(area, 'ArrowUp');
            expect(brightness()).toBeGreaterThan(brightnessBefore);

            const alphaBefore = valueNow(alpha);
            press(alpha, 'ArrowRight');
            expect(valueNow(alpha)).toBeGreaterThan(alphaBefore);

            // The hue track runs from 360 on the left to 0 on the right, so Right lowers the hue.
            expect(valueNow(hue)).toBe(240);
            press(hue, 'ArrowRight');
            expect(valueNow(hue)).toBeLessThan(240);
            press(hue, 'ArrowLeft');
            expect(valueNow(hue)).toBe(240);
        });
    });
});
