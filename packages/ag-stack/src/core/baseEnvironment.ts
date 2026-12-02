import type { AgBeanCollection } from '../interfaces/agBeanCollection';
import type { AgStylesChangedEvent, BaseEvents } from '../interfaces/baseEvents';
import type { BaseProperties } from '../interfaces/baseProperties';
import type { IEnvironment } from '../interfaces/iEnvironment';
import type { IPropertiesService } from '../interfaces/iProperties';
import {
    _injectCoreAndModuleCSS,
    _injectGlobalCSS,
    _isStyleInjectionDisabled,
    _unregisterInstanceUsingThemingAPI,
} from '../theming/inject';
import { defaultModeName } from '../theming/partImpl';
import type { StaticCssTheme } from '../theming/staticCssThemeTypes';
import { _isStaticCssTheme } from '../theming/staticCssThemeTypes';
import { _initStyledRootFromInnerOfThreeElements } from '../theming/styledRoot';
import type { Theme } from '../theming/theme';
import type { _ThemeHooks } from '../theming/themeHooks';
import { ThemeImpl, uninstallLegacyCSS } from '../theming/themeImpl';
import type { _ThemeChartThemeResolution } from '../theming/themeImpl';
import type { ParamType } from '../theming/themeTypeUtils';
import { paramToVariableName } from '../theming/themeUtils';
import { _getDocument } from '../utils/document';
import { _createAgElement, _observeResize } from '../utils/dom';
import { AgAbstractBean } from './agAbstractBean';

const LIST_ITEM_HEIGHT: CssVariable<BaseCssChangeKeys> = {
    changeKey: 'listItemHeight',
    type: 'length',
    defaultValue: 24,
};

// The instance id goes on the root element (and drag images) so that an event can tell this instance from one
// nested inside it, as with master/detail grids: copy/paste and the like must run on one instance only.
const INSTANCE_DOM_KEY = '__ag_grid_instance';
type InstanceTaggedElement = Element & { [INSTANCE_DOM_KEY]?: number };
let instanceSequence = 0;

/** @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export abstract class BaseEnvironment<
    TBeanCollection extends AgBeanCollection<TProperties, TGlobalEvents, TCommon, TPropertiesService>,
    TProperties extends BaseProperties,
    TGlobalEvents extends BaseEvents,
    TCommon,
    TPropertiesService extends IPropertiesService<TProperties>,
    TChangeKeys extends BaseCssChangeKeys = BaseCssChangeKeys,
>
    extends AgAbstractBean<TBeanCollection, TProperties, TGlobalEvents, TPropertiesService>
    implements IEnvironment
{
    beanName = 'environment' as const;

    private readonly instanceId = instanceSequence++;
    protected eRootDiv: HTMLElement;
    public eStyleContainer: HTMLElement;
    public cssLayer: string | undefined;
    public styleNonce: string | undefined;
    private mutationObserver: MutationObserver;
    private themeMode: string;
    private readonly sizeEls = new Map<CssVariable<TChangeKeys>, HTMLElement>();
    private readonly lastKnownValues = new Map<CssVariable<TChangeKeys>, number>();
    private eMeasurementContainer: HTMLElement | undefined;
    public sizesMeasured = false;

    public wireBeans(beans: TBeanCollection): void {
        this.eRootDiv = beans.eRootDiv;
    }

    private theme: _ThemeHooks | undefined;
    private readonly globalCSS = new Map<string, string>();

    protected abstract initVariables(): void;
    protected abstract getAdditionalCss(): Map<string, string[]>;

    protected abstract postProcessThemeChange(
        newTheme: _ThemeHooks | undefined,
        themeProperty?: Theme | StaticCssTheme | 'legacy'
    ): void;

    protected abstract getDefaultTheme(): Theme;

    protected abstract themeError(theme: Theme | StaticCssTheme | 'legacy'): void;

    protected abstract shadowRootError(): void;

    protected abstract varError(cssName: string, defaultValue: number): void;

    public setInstanceDomData(element: HTMLElement): void {
        (element as InstanceTaggedElement)[INSTANCE_DOM_KEY] = this.instanceId;
    }

    /** True when the nearest tagged ancestor of `element` belongs to this instance. */
    public isElementInThisInstance(element: Element): boolean {
        let pointer: Element | null = element;
        while (pointer) {
            const instanceId = (pointer as InstanceTaggedElement)[INSTANCE_DOM_KEY];
            if (instanceId != null) {
                return instanceId === this.instanceId;
            }
            pointer = pointer.parentElement ?? (pointer.getRootNode() as ShadowRoot).host ?? null;
        }
        return false;
    }

    public postConstruct(): void {
        const { gos, eRootDiv } = this;
        this.setInstanceDomData(eRootDiv);
        const themeStyleContainer = gos.get('themeStyleContainer');
        const hasShadowRootGlobal = typeof ShadowRoot !== 'undefined';
        const isShadowRoot = hasShadowRootGlobal && eRootDiv.getRootNode() instanceof ShadowRoot;
        this.eStyleContainer =
            (typeof themeStyleContainer === 'function' ? themeStyleContainer() : themeStyleContainer) ??
            (isShadowRoot ? eRootDiv : document.head);
        if (!themeStyleContainer && !isShadowRoot && hasShadowRootGlobal) {
            warnOnAttachToShadowRoot(eRootDiv, this.shadowRootError.bind(this), this.addDestroyFunc.bind(this));
        }
        this.cssLayer = gos.get('themeCssLayer');
        this.styleNonce = gos.get('styleNonce');
        this.addManagedPropertyListener('theme', () => this.handleThemeChange());
        this.handleThemeChange();

        this.mutationObserver = new MutationObserver(() => {
            this.fireStylesChangedEvent('theme');
        });
        this.addDestroyFunc(() => this.mutationObserver.disconnect());

        // Theme mode selectors cannot reach across a shadow boundary, so only the grid's own tree can set its mode
        const themeModeRoot = isShadowRoot ? eRootDiv.getRootNode() : _getDocument(this.beans).documentElement;
        this.addDestroyFunc(observeThemeModeAttributes(themeModeRoot, this.onThemeModeAttributeChanged.bind(this)));

        this.initStyledRoot();
        this.getSizeEl(LIST_ITEM_HEIGHT);
        this.initVariables();

        this.addDestroyFunc(() => _unregisterInstanceUsingThemingAPI(this));
    }

    public getStyledRootClasses(
        hasAncestorStyledRoot?: boolean,
        legacyThemeClassesInherited?: boolean
    ): [inheritClass: string, applyClass: string, directionClass: string] {
        const [inheritClass, applyClass] = this.theme?._getCssClasses() ?? [
            '',
            this.useLegacyThemeClasses(legacyThemeClassesInherited),
        ];
        const directionClass = this.gos.get('enableRtl') ? 'ag-rtl' : 'ag-ltr';
        // A grid nested within another grid's styled root inherits its theme, so its
        // own styled root must not re-apply the theme classes. Note it's intentional that
        // useLegacyThemeClasses is called above even when its result is discarded: it also
        // sets up the observer that fires theme change events when ancestor classes change.
        if (hasAncestorStyledRoot) {
            return ['', '', directionClass];
        }
        return [inheritClass, applyClass, directionClass];
    }

    /**
     * Get legacy theme classes, setting up a mutation observer to watch for changes on first call.
     * When `legacyThemeClassesInherited` is set, returns '' instead of the classes while still
     * walking the ancestors to set up the observer.
     */
    private useLegacyThemeClasses(legacyThemeClassesInherited?: boolean): string {
        const themeClasses = new Set<string>();
        // rebuild the observer set every time we call this function, to handle
        // edge cases where the grid is initialised outside the DOM or moved
        this.mutationObserver.disconnect();
        let node = this.eRootDiv.parentElement;
        while (node) {
            if (!node.classList.contains('ag-styled-root')) {
                let isThemeEl = false;
                for (const cls of node.classList) {
                    if (cls.startsWith('ag-theme-')) {
                        isThemeEl = true;
                        themeClasses.add(cls);
                    }
                }
                if (isThemeEl) {
                    this.mutationObserver.observe(node, {
                        attributes: true,
                        attributeFilter: ['class'],
                    });
                }
            }
            node = node.parentElement;
        }
        return legacyThemeClassesInherited ? '' : [...themeClasses].join(' ');
    }

    public onThemeChanged(handler: () => void): () => void {
        const listener = (e: AgStylesChangedEvent) => {
            if (e.themeChanged) {
                handler();
            }
        };
        this.eventSvc.addListener('stylesChanged', listener);
        return () => this.eventSvc.removeListener('stylesChanged', listener);
    }

    /** The chart themes the grid theme carries for the active theme mode, or undefined for legacy and static CSS themes. */
    public getThemeChartTheme(): _ThemeChartThemeResolution | undefined {
        const { theme } = this;
        return theme instanceof ThemeImpl ? theme._getChartTheme(this.getThemeMode()) : undefined;
    }

    // Matches the elements the theme mode CSS selectors read `data-ag-theme-mode` from
    private getThemeMode(): string {
        const ancestorModes: string[] = [];
        let element: HTMLElement | null = this.eRootDiv;
        while (element) {
            const mode = element.dataset.agThemeMode;
            if (mode != null && element.matches('html, body, .ag-theme-mode')) {
                ancestorModes.push(mode);
            }
            element = element.parentElement;
        }
        const { theme } = this;
        return theme instanceof ThemeImpl
            ? theme._getEffectiveMode(ancestorModes)
            : (ancestorModes[0] ?? defaultModeName);
    }

    private onThemeModeAttributeChanged(): void {
        const previousThemeMode = this.themeMode;
        this.themeMode = this.getThemeMode();
        if (!this.theme || this.themeMode === previousThemeMode) {
            return;
        }
        this.fireStylesChangedEvent('theme');
    }

    public addGlobalCSS(css: string, debugId: string): void {
        this.globalCSS.set(css, debugId);
        if (this.theme?._injectsGridCss) {
            _injectGlobalCSS(css, this.eStyleContainer, debugId, this.cssLayer, 0, this.styleNonce);
        }
    }

    public getDefaultListItemHeight(): number {
        return this.getCSSVariablePixelValue(LIST_ITEM_HEIGHT);
    }

    protected getCSSVariablePixelValue(variable: CssVariable<TChangeKeys>): number {
        const cached = this.lastKnownValues.get(variable);
        if (cached != null) {
            return cached;
        }
        const measurement = this.measureSizeEl(variable);
        if (typeof measurement !== 'number') {
            return variable.defaultValue;
        }
        this.lastKnownValues.set(variable, measurement);
        return measurement;
    }

    private measureSizeEl(variable: CssVariable<TChangeKeys>): number | 'detached' | 'no-styles' | 'no-length' {
        const sizeEl = this.getSizeEl(variable);
        if (sizeEl.offsetParent == null) {
            return 'detached';
        }
        // subtract 1px measurement offset. We add this at apply time to distinguish between 0 and 'none'
        const newSize = sizeEl.offsetWidth - 1;
        if (newSize === NO_VALUE_SENTINEL) {
            return 'no-styles';
        }
        this.sizesMeasured = true;
        if (newSize < 0) {
            return 'no-length';
        }
        return newSize;
    }

    public getMeasurementContainer(): HTMLElement {
        let container = this.eMeasurementContainer;
        if (!container) {
            container = this.eMeasurementContainer = _createAgElement({ tag: 'div', cls: 'ag-measurement-container' });
            this.eRootDiv.appendChild(container);
            this.addDestroyFunc(() => container?.remove());
        }
        return container;
    }

    protected getSizeEl(variable: CssVariable<TChangeKeys>): HTMLElement {
        let sizeEl = this.sizeEls.get(variable);
        if (sizeEl) {
            return sizeEl;
        }
        const container = this.getMeasurementContainer();

        sizeEl = _createAgElement({ tag: 'div' });

        const cssName = this.setSizeElStyles(sizeEl, variable);
        container.appendChild(sizeEl);
        this.sizeEls.set(variable, sizeEl);

        const { type, noWarn } = variable;

        if (type !== 'length' && type !== 'border') {
            return sizeEl;
        }

        let lastMeasurement = this.measureSizeEl(variable);

        if (lastMeasurement === 'no-styles' && !noWarn) {
            // No value for the variable
            this.varError(cssName, variable.defaultValue);
        }

        const unsubscribe = _observeResize(this.beans, sizeEl, () => {
            const newMeasurement = this.measureSizeEl(variable);
            if (newMeasurement === 'detached' || newMeasurement === 'no-styles') {
                return;
            }
            this.lastKnownValues.set(variable, newMeasurement === 'no-length' ? variable.defaultValue : newMeasurement);
            if (newMeasurement !== lastMeasurement) {
                lastMeasurement = newMeasurement;
                this.fireStylesChangedEvent(variable.changeKey);
            }
        });
        this.addDestroyFunc(() => unsubscribe());

        return sizeEl;
    }

    protected setSizeElStyles(sizeEl: HTMLElement, variable: CssVariable<TChangeKeys>): string {
        const { changeKey, type } = variable;
        let cssName = paramToVariableName(changeKey);
        if (type === 'border') {
            if (cssName.endsWith('-width')) {
                cssName = cssName.slice(0, -6);
            }
            sizeEl.className = 'ag-measurement-element-border';
            // add 1px measurement offset to match lengths. The same trick to distinguish 0 and 'none'
            // does not work for borders, but we still need to compensate for the 1px subtracted at measurement time
            sizeEl.style.paddingLeft = '1px';
            sizeEl.style.setProperty(
                '--ag-internal-measurement-border',
                `var(${cssName}, solid ${NO_VALUE_SENTINEL}px)`
            );
        } else {
            // add 1px measurement offset using calc, to distinguish explicit zero (evaluates to 1px width)
            // from 'none' or non-number value (evaluates to 0px width)
            sizeEl.style.width = `calc(var(${cssName}, ${NO_VALUE_SENTINEL}px) + 1px)`;
        }
        return cssName;
    }

    private handleThemeChange(): void {
        const newTheme = this.resolveTheme();
        if (newTheme !== this.theme) {
            this.handleNewTheme(newTheme);
        }
        this.themeMode = this.getThemeMode();
        this.postProcessThemeChange(newTheme, this.gos.get('theme'));
    }

    /** The theme set by the `theme` option or its default, or undefined for legacy themes or an invalid value. */
    private resolveTheme(): _ThemeHooks | undefined {
        const themeProperty = this.gos.get('theme');
        if (themeProperty === 'legacy') {
            return undefined;
        }
        const theme = themeProperty ?? this.getDefaultTheme();
        if (theme instanceof ThemeImpl || _isStaticCssTheme(theme)) {
            return theme;
        }
        this.themeError(theme);
        return undefined;
    }

    private handleNewTheme(newTheme: _ThemeHooks | undefined): void {
        const { eStyleContainer, cssLayer, styleNonce, globalCSS } = this;
        this.theme = newTheme;
        if (newTheme && !_isStyleInjectionDisabled()) {
            uninstallLegacyCSS();
        }
        if (newTheme?._injectsGridCss) {
            _injectCoreAndModuleCSS(eStyleContainer, cssLayer, styleNonce, this.getAdditionalCss());
            for (const [css, debugId] of globalCSS) {
                _injectGlobalCSS(css, eStyleContainer, debugId, cssLayer, 0, styleNonce);
            }
        } else {
            _unregisterInstanceUsingThemingAPI(this);
        }
        newTheme?._startUse?.({
            environment: this,
            styleContainer: eStyleContainer,
            cssLayer,
            nonce: styleNonce,
            loadThemeGoogleFonts: this.gos.get('loadThemeGoogleFonts'),
        });
        this.fireStylesChangedEvent('theme');
    }

    protected fireStylesChangedEvent(change: keyof TChangeKeys & string): void {
        this.eventSvc.dispatchEvent({
            type: 'stylesChanged',
            [`${change}Changed`]: true,
        });
    }

    // overridden by studio
    protected initStyledRoot(): void {
        // The grid's styled root is a descendant of any legacy theme element found by the
        // ancestor walk, so unlike detached styled roots (popups etc.) it must not copy the
        // theme classes onto itself.
        const legacyThemeClassesInherited = true;
        this.addDestroyFunc(
            _initStyledRootFromInnerOfThreeElements(
                this,
                this.eRootDiv,
                undefined,
                this.beans.hasAncestorStyledRoot,
                legacyThemeClassesInherited
            )
        );
    }
}

/** @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export type CssVariable<TChangeKeys extends BaseCssChangeKeys> = {
    changeKey: keyof TChangeKeys & string;
    type: ParamType;
    defaultValue: number;
    noWarn?: boolean;
};

/** @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export interface BaseCssChangeKeys {
    theme: true;
    listItemHeight: true;
}

const NO_VALUE_SENTINEL = 15538;

interface ThemeModeObservation {
    observer: MutationObserver;
    listeners: Set<() => void>;
}

const themeModeObservations = new Map<Node, ThemeModeObservation>();

// OPTIMIZATION: one observer per document or shadow root, so each attribute mutation checks a single registration
function observeThemeModeAttributes(root: Node, listener: () => void): () => void {
    let observation = themeModeObservations.get(root);
    if (!observation) {
        const listeners = new Set<() => void>();
        const observer = new MutationObserver(function notifyThemeModeListeners() {
            for (const themeModeListener of listeners) {
                themeModeListener();
            }
        });
        observer.observe(root, {
            attributes: true,
            attributeFilter: ['data-ag-theme-mode'],
            subtree: true,
        });
        observation = { observer, listeners };
        themeModeObservations.set(root, observation);
    }
    const { observer, listeners } = observation;
    listeners.add(listener);
    return () => {
        listeners.delete(listener);
        if (listeners.size === 0) {
            observer.disconnect();
            themeModeObservations.delete(root);
        }
    };
}

const warnOnAttachToShadowRoot = (
    el: HTMLElement,
    errorCallback: () => void,
    onDestroy: (handler: () => void) => void
) => {
    // only retry for a minute, to prevent our tests (and potentially customer's
    // tests) from hanging if they try to use vi.runAllTimers() to run the interval
    // until it terminates
    let retries = 60;
    const interval = setInterval(() => {
        if (typeof ShadowRoot !== 'undefined' && el.getRootNode() instanceof ShadowRoot) {
            errorCallback();
            clearInterval(interval);
        }
        if (el.isConnected || --retries < 0) {
            clearInterval(interval);
        }
    }, 1000);
    onDestroy(() => clearInterval(interval));
};
