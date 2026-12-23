// Entry point for `ag-stack/core`, which must type-check without `lib.dom` (`build:test` checks it
// against `tsconfig.core.json` and `tsconfig.core.worker.json`). Import each export from its own module.
export { AgAbstractBean } from './core/agAbstractBean';
export type { AgBeanStubEvent } from './core/agAbstractBean';
export { _debounce } from './utils/debounce';
export { createBeanGraph } from './core/agBeanGraph';
export type { AgBeanGraph, AgBeansFor, AgBeanView, AgDeclaredDeps, AgGraphBean } from './core/agBeanGraph';
export { createBeanList } from './core/agBeanList';
export type { AgBeanSource } from './core/agBeanList';
export { BaseEventService } from './events/baseEventService';
export { LocalEventService } from './events/localEventService';
export type { AgEventService, AgRawEvents, ICommonSource, WithoutCommon } from './interfaces/iEvent';
export type { AgEvent } from './interfaces/agEvent';
export type { AgCoreBeanCollection } from './interfaces/agCoreBeanCollection';
export type {
    AgPropertyChangeSet,
    AgPropertyChangedListener,
    AgPropertyChangedSource,
    AgPropertyKey,
    AgPropertyValueChangedEvent,
    AgPropertyValueChangedListener,
    IPropertiesService,
    IObservablePropertiesService,
    IPropertiesChangedSource,
} from './interfaces/iProperties';
export type { BaseCoreProperties } from './interfaces/baseCoreProperties';
export {
    _compareDateTimeInstants,
    _isValidDate,
    _parseDateTimeFromString,
    _parseDateTimeInstant,
    _serialiseDate,
} from './utils/date';
export { _getOwn } from './utils/generic';
export { _camelCaseToHumanText, _escapeString, _splitBracketed } from './utils/string';
export type { IconValue } from './interfaces/iIcon';
export type { IEventListener } from './interfaces/iEventEmitter';
export type { Part } from './theming/part';
export type { SharedThemeParams } from './theming/shared/shared-css';
export type { StaticCssTheme, StaticCssThemeName, StaticCssThemeOptions } from './theming/staticCssThemeTypes';
export type { Theme } from './theming/theme';
export type {
    BackdropFilterFunction,
    BackdropFilterValue,
    BorderValue,
    ColorSchemeValue,
    ColorValue,
    FontFamilyValue,
    FontStyleValue,
    FontWeightValue,
    ImageValue,
    LengthValue,
    ScaleValue,
    ScrollbarWidthValue,
    ShadowValue,
    TextDecorationValue,
} from './theming/themeTypes';
