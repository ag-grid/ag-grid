import type { AgChartThemePalette } from 'ag-charts-types';
import {
    FAST_TEST_TIMINGS,
    RefPlaceholder,
    _addManagedElementListeners,
    _areEqual,
    _clearElement,
    _getAbsoluteWidth,
    _radioCssClass,
    _setAriaHidden,
    _setAriaLabel,
    _setAriaRole,
    _setDisplayed,
} from 'ag-stack';

import type { BeanCollection, ElementParams } from 'ag-grid-community';
import { Component, _createElement, _createIconNoSpan } from 'ag-grid-community';

import type { ChartController } from '../../chartController';
import { isStockTheme } from '../../chartProxies/chartTheme';
import type { ChartTranslationService } from '../../services/chartTranslationService';
import { MiniChartsContainer } from './miniChartsContainer';

type AnimationDirection = 'left' | 'right';

/** Matches the `ag-animating` slide transition; a palette change is ignored until it ends. */
const PALETTE_SLIDE_DURATION = FAST_TEST_TIMINGS ? 0 : 300;

const ChartSettingsPanelElement: ElementParams = {
    tag: 'div',
    cls: 'ag-chart-settings-wrapper',
    children: [
        {
            tag: 'div',
            ref: 'eMiniChartsContainer',
            cls: 'ag-chart-settings-mini-charts-container ag-scrollable-container',
        },
        {
            tag: 'div',
            ref: 'eNavBar',
            cls: 'ag-chart-settings-nav-bar',
            children: [
                {
                    tag: 'div',
                    ref: 'ePrevBtn',
                    cls: 'ag-chart-settings-prev',
                    children: [{ tag: 'button', ref: 'ePrevButton', cls: 'ag-button ag-chart-settings-prev-button' }],
                },
                { tag: 'div', ref: 'eCardSelector', cls: 'ag-chart-settings-card-selector' },
                {
                    tag: 'div',
                    ref: 'eNextBtn',
                    cls: 'ag-chart-settings-next',
                    children: [{ tag: 'button', ref: 'eNextButton', cls: 'ag-button ag-chart-settings-next-button' }],
                },
            ],
        },
    ],
};

export class ChartSettingsPanel extends Component {
    private chartTranslation: ChartTranslationService;

    public wireBeans(beans: BeanCollection): void {
        this.chartTranslation = beans.chartTranslation as ChartTranslationService;
    }

    private readonly eMiniChartsContainer: HTMLElement = RefPlaceholder;
    private readonly eNavBar: HTMLElement = RefPlaceholder;
    private readonly eCardSelector: HTMLElement = RefPlaceholder;
    private readonly ePrevBtn: HTMLElement = RefPlaceholder;
    private readonly eNextBtn: HTMLElement = RefPlaceholder;
    private readonly ePrevButton: HTMLElement = RefPlaceholder;
    private readonly eNextButton: HTMLElement = RefPlaceholder;

    private miniChartsContainers: MiniChartsContainer[] = [];
    private cardItems: HTMLElement[] = [];

    private activePaletteIndex = 0;
    private palettes: AgChartThemePalette[] = [];
    private themes: string[] = [];

    private isAnimating: boolean;

    constructor(private readonly chartController: ChartController) {
        super(ChartSettingsPanelElement);
    }

    public postConstruct() {
        _setAriaRole(this.eCardSelector, 'img');
        this.resetPalettes();

        const isRtl = this.gos.get('enableRtl');
        this.addNavIcon(this.ePrevBtn, isRtl ? 'chartsThemeNext' : 'chartsThemePrevious');
        this.addNavIcon(this.eNextBtn, isRtl ? 'chartsThemePrevious' : 'chartsThemeNext');

        _setAriaLabel(this.ePrevButton, this.chartTranslation.translate('ariaChartPalettePrevious'));
        _setAriaLabel(this.eNextButton, this.chartTranslation.translate('ariaChartPaletteNext'));

        _addManagedElementListeners(this, this.ePrevBtn, {
            click: () => this.setActivePalette(this.getPrev(), 'left'),
        });
        _addManagedElementListeners(this, this.eNextBtn, {
            click: () => this.setActivePalette(this.getNext(), 'right'),
        });

        // change the selected chart when a combo chart is modified via the data panel, i.e. the custom combo should be selected
        const reset = () => this.resetPalettes(true);
        this.addManagedListeners(this.chartController, {
            chartTypeChanged: reset,
            chartApiUpdate: reset,
        });

        this.scrollSelectedIntoView();
    }

    private addNavIcon(wrapper: HTMLElement, iconName: 'chartsThemePrevious' | 'chartsThemeNext'): void {
        const icon = _createIconNoSpan(iconName, this.beans)!;
        _setAriaHidden(icon, true);
        wrapper.prepend(icon);
    }

    private scrollSelectedIntoView(): void {
        // the panel is not immediately visible due to the slide animation, so we add a
        // setTimeout to wait until the panel animation is over and is able to scroll
        setTimeout(() => {
            if (!this.isAlive()) {
                return;
            }
            const isMiniChartsContainerVisible = (miniChartsContainers: MiniChartsContainer) => {
                return !miniChartsContainers.getGui().classList.contains('ag-hidden');
            };
            const currentMiniChartContainer = this.miniChartsContainers.find(isMiniChartsContainerVisible);
            const currentChart = currentMiniChartContainer!.getGui().querySelector('.ag-selected') as HTMLElement;

            if (currentChart) {
                const parent = currentChart.offsetParent as HTMLElement;
                if (parent) {
                    this.eMiniChartsContainer.scrollTo(0, parent.offsetTop);
                }
            }
        }, 250);
    }

    private resetPalettes(forceReset?: boolean): void {
        const palettes = this.chartController.getPalettes();
        const chartGroups = this.gos.get('chartToolPanelsDef')?.settingsPanel?.chartGroupsDef;

        if ((_areEqual(palettes, this.palettes) && !forceReset) || this.isAnimating) {
            return;
        }

        this.palettes = palettes;
        this.themes = this.chartController.getThemeNames();
        this.activePaletteIndex = this.themes.findIndex((name) => name === this.chartController.getChartThemeName());
        this.cardItems = [];

        _clearElement(this.eCardSelector);

        this.destroyMiniCharts();

        const { themes } = this;

        this.palettes.forEach((palette, index) => {
            const isActivePalette = this.activePaletteIndex === index;
            const { fills = [], strokes = [] } = palette;
            const themeName = themes[index];
            const isCustomTheme = !isStockTheme(themeName);
            const miniChartsContainer = this.createBean(
                new MiniChartsContainer(this.chartController, fills, strokes, isCustomTheme, chartGroups)
            );

            this.miniChartsContainers.push(miniChartsContainer);
            this.eMiniChartsContainer.appendChild(miniChartsContainer.getGui());
            this.addCardLink(index);

            if (isActivePalette) {
                miniChartsContainer.updateSelectedMiniChart();
            } else {
                miniChartsContainer.setDisplayed(false);
            }
        });

        _setDisplayed(this.eNavBar, this.palettes.length > 1);
        _radioCssClass(this.cardItems[this.activePaletteIndex], 'ag-selected', 'ag-not-selected');
        _setAriaLabel(this.eCardSelector, this.getPageLabel());
    }

    private getPageLabel(): string | null {
        if (this.activePaletteIndex < 0) {
            return null;
        }

        return this.chartTranslation.translate('ariaChartPalettePage', {
            page: String(this.activePaletteIndex + 1),
            total: String(this.palettes.length),
        });
    }

    private addCardLink(index: number): void {
        const link = _createElement({ tag: 'div', cls: 'ag-chart-settings-card-item' });
        _setAriaHidden(link, true);

        _addManagedElementListeners(this, link, {
            click: () => {
                this.setActivePalette(index, index < this.activePaletteIndex ? 'left' : 'right');
            },
        });

        this.eCardSelector.appendChild(link);
        this.cardItems.push(link);
    }

    private getPrev(): number {
        let prev = this.activePaletteIndex - 1;

        if (prev < 0) {
            prev = this.palettes.length - 1;
        }

        return prev;
    }

    private getNext(): number {
        let next = this.activePaletteIndex + 1;

        if (next >= this.palettes.length) {
            next = 0;
        }

        return next;
    }

    private setActivePalette(index: number, animationDirection: AnimationDirection) {
        if (this.isAnimating || this.activePaletteIndex === index) {
            return;
        }

        _radioCssClass(this.cardItems[index], 'ag-selected', 'ag-not-selected');

        const currentPalette = this.miniChartsContainers[this.activePaletteIndex];
        const currentGui = currentPalette.getGui();
        const futurePalette = this.miniChartsContainers[index];
        const nextGui = futurePalette.getGui();

        currentPalette.updateSelectedMiniChart();
        futurePalette.updateSelectedMiniChart();

        const multiplier = animationDirection === 'left' ? -1 : 1;
        const final = (nextGui.style.left = `${_getAbsoluteWidth(this.getGui()) * multiplier}px`);

        this.activePaletteIndex = index;

        const pageLabel = this.getPageLabel()!;
        _setAriaLabel(this.eCardSelector, pageLabel);
        // focus stays on the arrow button, so announce the change explicitly
        this.beans.ariaAnnounce?.announceValue(pageLabel, 'chartPalette');

        this.isAnimating = true;

        const animatingClass = 'ag-animating';

        futurePalette.setDisplayed(true);
        currentPalette.addCss(animatingClass);
        futurePalette.addCss(animatingClass);

        this.chartController.setChartThemeName(this.themes[index]);

        window.setTimeout(() => {
            currentGui.style.left = `${-Number.parseFloat(final)}px`;
            nextGui.style.left = '0px';
        }, 0);

        window.setTimeout(() => {
            this.isAnimating = false;

            currentPalette.removeCss(animatingClass);
            futurePalette.removeCss(animatingClass);
            currentPalette.setDisplayed(false);
        }, PALETTE_SLIDE_DURATION);
    }

    private destroyMiniCharts(): void {
        _clearElement(this.eMiniChartsContainer);

        this.miniChartsContainers = this.destroyBeans(this.miniChartsContainers);
    }

    public override destroy(): void {
        this.destroyMiniCharts();
        super.destroy();
    }
}
