import type { IconValue } from 'ag-stack';
import { _fuzzySuggestions, _hasOwn, _isStaticCssTheme, _staticCssGridFile } from 'ag-stack';

import type { ApiFunction, ApiFunctionName } from '../api/iApiFunction';
import type { NamedBean } from '../context/bean';
import { BeanStub } from '../context/beanStub';
import type { BeanCollection, DynamicBeanName, UserComponentName } from '../context/context';
import type { ColDef, ColGroupDef } from '../entities/colDef';
import type { GridOptions } from '../entities/gridOptions';
import type { AgPublicEventType } from '../eventTypes';
import { INITIAL_GRID_OPTION_KEYS } from '../gridOptionsInitial';
import type { PropertyChangedSource } from '../gridOptionsService';
import type { AdvancedFilterModel } from '../interfaces/advancedFilterModel';
import { _PUBLIC_EVENT_HANDLERS_MAP } from '../publicEventHandlersMap';
import type { IconName } from '../utils/icon';
import { ICON_NAME_TO_VALUE } from '../utils/iconNameToValue';
import { VERSION } from '../version';
import { validateApiFunction } from './apiFunctionValidator';
import { getError } from './errorMessages/errorText';
import { provideValidationServiceLogger } from './logging';
import { COL_DEF_VALIDATORS } from './rules/colDefValidations';
import { DYNAMIC_BEAN_MODULES } from './rules/dynamicBeanValidations';
import { GRID_OPTIONS_VALIDATORS } from './rules/gridOptionsValidations';
import { DEPRECATED_ICONS_V33, ICON_VALUES } from './rules/iconValidations';
import {
    _findIconSetFile,
    _findInvalidStaticCssThemeValues,
    _findLegacyOnlyVariables,
    _readStaticCssVersion,
} from './rules/themeValidations';
import { USER_COMP_MODULES } from './rules/userCompValidations';
import type { DependentValues, OptionsValidator, RequiredOptions, ValidationWarning } from './validationTypes';
import { _createValidationWarning, _emitValidationWarning } from './validationTypes';

export class ValidationService extends BeanStub implements NamedBean {
    beanName = 'validation' as const;

    private gridOptions: GridOptions;
    /**
     * Caches per-property-name validation results keyed by objectName.
     * Each inner map records: property name → true if valid for runtime checks, false if not.
     * A property is invalid if it has an unsupported row model, or is an unrecognised name.
     * Deprecation warnings and fuzzy suggestions are emitted once when first encountered.
     */
    private readonly propertyNameCache: Map<string, Map<string, boolean>> = new Map();
    /** Event types already reported as deprecated via `api.addEventListener`, so each is reported once. */
    private readonly deprecatedEventsReported = new Set<string>();

    public wireBeans(beans: BeanCollection): void {
        this.gridOptions = beans.gridOptions;
        provideValidationServiceLogger(getError);
    }

    public postConstruct(): void {
        // validation is the last bean initialised, so the theme classes are already on the styled root for the first
        // check, and the styled root's stylesChanged listener re-applies them before this one runs
        const checkTheme = this.checkTheme.bind(this);
        this.addManagedEventListeners({ stylesChanged: checkTheme });
        checkTheme();
    }

    public warnOnInitialPropertyUpdate(source: PropertyChangedSource, key: string): void {
        if (source === 'api' && (INITIAL_GRID_OPTION_KEYS as any)[key]) {
            this.warn(22, { key });
        }
    }

    public processGridOptions(options: GridOptions): void {
        this.processOptions(options, GRID_OPTIONS_VALIDATORS());
        if (options.enableFilterHandlers !== false) {
            return;
        }
        this.beans.log.deprecated(348);
    }

    /**
     * Warns once per event type when a listener is added via `api.addEventListener` for an event whose
     * grid option (`on<Event>`) is deprecated. Reuses the grid option deprecation entries so the version
     * and message are defined in one place, rewriting the `on<Event>` option names in the message to the
     * event names `addEventListener` takes.
     */
    public validateEventListener(eventType: string): void {
        const handlerName = _PUBLIC_EVENT_HANDLERS_MAP[eventType as AgPublicEventType];
        const deprecation = handlerName && GRID_OPTIONS_VALIDATORS().deprecations[handlerName];
        if (!deprecation || this.deprecatedEventsReported.has(eventType)) {
            return;
        }
        this.deprecatedEventsReported.add(eventType);
        const { version, message } = deprecation;
        const eventMessage = message?.replace(
            /\bon([A-Z]\w*)/g,
            (_, name: string) => name[0].toLowerCase() + name.slice(1)
        );
        this.beans.log.deprecated(306, { version, name: eventType, message: eventMessage });
    }

    public validateApiFunction<TFunctionName extends ApiFunctionName>(
        functionName: TFunctionName,
        apiFunction: ApiFunction<TFunctionName>
    ): ApiFunction<TFunctionName> {
        return validateApiFunction(functionName, apiFunction, this.beans);
    }

    public missingUserComponent(
        propertyName: string,
        componentName: string,
        agGridDefaults: { [key in UserComponentName]?: any },
        jsComps: { [key: string]: any }
    ): void {
        this.checkUserComponent(propertyName, componentName, agGridDefaults, jsComps);
    }

    private checkUserComponent(
        propertyName: string,
        componentName: string,
        agGridDefaults: { [key in UserComponentName]?: any },
        jsComps: { [key: string]: any }
    ): void {
        const moduleForComponent = USER_COMP_MODULES[componentName as UserComponentName];
        if (moduleForComponent) {
            this.gos.assertModuleRegistered(
                moduleForComponent,
                `AG Grid \`${propertyName}\` component: \`${componentName}\``
            );
            return;
        }
        // Resolve the valid component names here (where the maps live) and fuzzy-match them now, so
        // only the handful of suggestions travels in the error-page URL rather than the full registry.
        const validComponents = [
            // Don't include the old names / internals in potential suggestions
            ...Object.keys(agGridDefaults ?? {}).filter(
                (k) => !['agCellEditor', 'agGroupRowRenderer', 'agSortIndicator'].includes(k)
            ),
            ...Object.keys(jsComps ?? {}).filter((k) => !!jsComps[k]),
        ];
        const suggestions = _fuzzySuggestions({
            inputValue: componentName,
            allSuggestions: validComponents,
            hideIrrelevant: true,
            maxSuggestions: 4,
        }).values;
        this.warn(101, { propertyName, componentName, suggestions });
    }

    public missingDynamicBean(beanName: DynamicBeanName): Error | undefined {
        const moduleName = DYNAMIC_BEAN_MODULES[beanName];
        return moduleName
            ? this.beans.log.errorToThrow(200, {
                  ...this.gos.getModuleErrorParams(),
                  moduleName,
                  reasonOrId: `\`${beanName}\``,
              })
            : undefined;
    }

    /** Checks the CSS, classes and variables that the grid's theme depends on. */
    private checkTheme(): void {
        const { eRootDiv, environment } = this.beans;
        const eMeasurementContainer = environment.getMeasurementContainer();
        const theme = this.gos.get('theme');
        const staticCssTheme = _isStaticCssTheme(theme) ? theme : undefined;
        if (staticCssTheme) {
            const invalidValues = _findInvalidStaticCssThemeValues(staticCssTheme.options);
            for (let i = 0, len = invalidValues.length; i < len; ++i) {
                this.warn(353, invalidValues[i]);
            }
        }
        if (theme === 'legacy' || !eMeasurementContainer.isConnected) {
            return;
        }
        // the legacy and static CSS files each set a marker variable on .ag-measurement-container, showing which are loaded
        const style = getComputedStyle(eMeasurementContainer);
        const legacyStylesLoaded = !!style.getPropertyValue('--ag-legacy-styles-loaded');
        if (staticCssTheme) {
            const linked = !!staticCssTheme.options.useLinkedImages;
            const gridCssVersion = _readStaticCssVersion(style, '--ag-static-css-loaded');
            if (legacyStylesLoaded) {
                this.error(349);
            } else if (!gridCssVersion) {
                this.warn(350, { linked });
            } else if (!!style.getPropertyValue('--ag-static-css-linked-loaded') !== linked) {
                this.warn(354, { linked });
            } else if (gridCssVersion !== VERSION) {
                this.warn(361, { file: _staticCssGridFile(linked), cssVersion: gridCssVersion, gridVersion: VERSION });
            } else {
                const iconSetFile = _findIconSetFile(staticCssTheme.options, style);
                if (iconSetFile && !iconSetFile.cssVersion) {
                    this.warn(351, iconSetFile);
                } else if (iconSetFile && iconSetFile.cssVersion !== VERSION) {
                    this.warn(361, { ...iconSetFile, gridVersion: VERSION });
                }
            }
        }
        // when legacy CSS is loaded, skip reporting legacy variables: that CSS sets them, not the application
        // (loading it is already reported by 106/239 or 343)
        if (!legacyStylesLoaded) {
            const replacements = _findLegacyOnlyVariables(eRootDiv);
            if (replacements.length > 0) {
                this.warn(332, { replacements });
            }
        }
    }

    /** Warns once per colId in an applied Advanced Filter model that the filter cannot apply. */
    public checkAdvancedFilterModel(
        model: AdvancedFilterModel | null,
        isColumnOffered: (colId: string) => boolean
    ): void {
        if (!model) {
            return;
        }
        const colIds = new Set<string>();
        this.collectAdvancedFilterColIds(model, colIds);
        colIds.forEach((colId) => {
            if (!isColumnOffered(colId)) {
                this.warn(this.beans.colModel.getNonPivotColById(colId) ? 342 : 341, { colId });
            }
        });
    }

    private collectAdvancedFilterColIds(model: AdvancedFilterModel, colIds: Set<string>): void {
        if (model.filterType !== 'join') {
            colIds.add(model.colId);
            return;
        }
        const conditions = model.conditions;
        for (let i = 0, len = conditions.length; i < len; ++i) {
            this.collectAdvancedFilterColIds(conditions[i], colIds);
        }
    }

    public validateIcon(iconName: IconName): void {
        this.checkIcon(iconName);
    }

    private checkIcon(iconName: IconName): void {
        if (DEPRECATED_ICONS_V33.has(iconName)) {
            this.warn(43, { iconName });
        }
        if (ICON_VALUES[iconName as IconValue]) {
            // directly referencing icon
            return;
        }
        this.warn(134, { iconName, suggestions: suggestIconNames(iconName) });
    }

    public isProvidedUserComp(compName: string): boolean {
        return !!USER_COMP_MODULES[compName as UserComponentName];
    }

    /** Should only be called via the GridOptionsService */
    public validateColDef(colDef: ColDef | ColGroupDef): void {
        this.processOptions(colDef, COL_DEF_VALIDATORS());
    }

    private processOptions<T extends object>(options: T, validator: OptionsValidator<T>): void {
        const { validations, deprecations, allProperties, allValidNames, objectName, docsUrl } = validator;
        const log = this.beans.log;

        const optionKeys = Object.keys(options) as (keyof T & string)[];
        let isValidMap = this.propertyNameCache.get(objectName);
        if (!isValidMap) {
            isValidMap = new Map();
            this.propertyNameCache.set(objectName, isValidMap);
        }

        // Check uncached property names: emit one-time warnings and record validity
        let hasInvalidName = false;
        for (const name of optionKeys) {
            if (isValidMap.has(name)) {
                // Already validated this property name
                continue;
            }

            const deprecation = _hasOwn(deprecations, name) ? deprecations[name as keyof T] : undefined;
            if (deprecation) {
                const { message, version } = deprecation;
                log.deprecated(306, { version, name, message });
            }

            const rules = validations[name as keyof T];
            const rowModel = this.gridOptions.rowModelType ?? 'clientSide';
            if (rules?.supportedRowModels && !rules.supportedRowModels.includes(rowModel)) {
                const value = options[name as keyof T];
                if (value == null || value === false) {
                    // Value is disabled (e.g. Vue wrapper passes rowData: null) — don't cache
                    // so the check runs again if a real value is provided later
                    continue;
                }
                log.warn(309, { name, rowModel, supportedRowModels: rules.supportedRowModels });
                isValidMap.set(name, false);
                continue;
            }

            if (!allValidNames.has(name)) {
                const suggestions = _fuzzySuggestions({
                    inputValue: name,
                    allSuggestions: allProperties,
                }).values.slice(0, 8);
                log.warn(307, { objectName, name, suggestions, hasContext: allValidNames.has('context') });
                hasInvalidName = true;
                isValidMap.set(name, false);
                continue;
            }

            isValidMap.set(name, true);
        }

        if (hasInvalidName && docsUrl) {
            const url = this.beans.frameworkOverrides.getDocLink(docsUrl);
            log.warn(310, { objectName, url });
        }

        // Run value-level validation only for properties marked valid
        const warnings = new Set<string>();
        const idWarnings: ValidationWarning[] = [];

        optionKeys.forEach((key: keyof T) => {
            if (isValidMap.get(key as string) === false) {
                // Don't perform runtime validations on invalid properties
                return;
            }

            const value = options[key];
            if (value == null || value === false) {
                // false implies feature is disabled, don't validate.
                return;
            }

            const rules = validations[key];
            if (!rules) {
                return;
            }

            const { dependencies, validate, expectedType } = rules;

            if (expectedType) {
                const actualType = typeof value;
                if (actualType !== expectedType) {
                    idWarnings.push(
                        _createValidationWarning(314, { key: String(key), expectedType, actualType, value })
                    );
                    return;
                }
            }

            if (dependencies) {
                const depWarnings = this.checkForRequiredDependencies(key, dependencies, options);
                if (depWarnings.length > 0) {
                    idWarnings.push(...depWarnings);
                    return;
                }
            }
            if (validate) {
                const warning = validate(options, this.gridOptions, this.beans);
                if (warning) {
                    if (typeof warning === 'string') {
                        warnings.add(warning);
                    } else {
                        idWarnings.push(warning);
                    }
                    return;
                }
            }
        });
        if (warnings.size > 0) {
            for (const warning of warnings) {
                _emitValidationWarning(warning, log);
            }
        }
        for (let i = 0, len = idWarnings.length; i < len; ++i) {
            idWarnings[i].emit(log);
        }
    }

    private checkForRequiredDependencies<T extends object>(
        key: keyof T,
        validator: RequiredOptions<T>,
        options: T
    ): ValidationWarning[] {
        // eslint-disable-next-line no-restricted-properties
        const optionEntries = Object.entries<DependentValues<T, keyof T>>(validator);
        const failedOptions = optionEntries.filter(([key, value]) => {
            const gridOptionValue = options[key as keyof T];
            return !value.required.includes(gridOptionValue);
        });

        return failedOptions.map(([failedKey, possibleOptions]: [string, DependentValues<any, any>]) => {
            const required = possibleOptions.required.map((o: any) => {
                if (o === null) {
                    return 'null';
                } else if (o === undefined) {
                    return 'undefined';
                }
                return String(o);
            });
            return _createValidationWarning(315, {
                key: String(key),
                failedKey,
                required,
                reason: possibleOptions.reason,
            });
        });
    }
}

function suggestIconNames(iconName: string): string[] {
    const hyphenatedName = iconName.replace(/[A-Z]/g, (char) => `-${char.toLowerCase()}`);
    if (ICON_VALUES[hyphenatedName as IconValue]) {
        return [hyphenatedName];
    }
    const cssSuggestions = _fuzzySuggestions({
        inputValue: hyphenatedName,
        allSuggestions: Object.keys(ICON_VALUES),
        hideIrrelevant: true,
        maxSuggestions: 3,
    }).values;
    const gridSuggestions = _fuzzySuggestions({
        inputValue: iconName,
        allSuggestions: Object.keys(ICON_NAME_TO_VALUE).filter((name) => !DEPRECATED_ICONS_V33.has(name as IconName)),
        hideIrrelevant: true,
        maxSuggestions: 3,
    }).values;
    return [...gridSuggestions, ...cssSuggestions].slice(0, 3);
}
