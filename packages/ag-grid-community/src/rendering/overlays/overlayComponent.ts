import type { IComponent } from 'ag-stack';

import type { AgGridCommon } from '../../interfaces/iCommon';
import { Component } from '../../widgets/component';

export type OverlayType = 'loading' | 'noRows' | 'noMatchingRows' | 'exporting' | 'fileInput';

interface ProvidedOverlayUserParams {
    /**
     * Override the default text of the provided overlay.
     */
    overlayText?: string;
}

/** Options for the provided loading overlay, set under `loading` in `overlayComponentParams`. */
export interface LoadingOverlayUserParams extends ProvidedOverlayUserParams {}
/** Options for the provided exporting overlay, set under `exporting` in `overlayComponentParams`. */
export interface ExportingOverlayUserParams extends ProvidedOverlayUserParams {}
/** Options for the provided no rows overlay, set under `noRows` in `overlayComponentParams`. */
export interface NoRowsOverlayUserParams extends ProvidedOverlayUserParams {}
/** Options for the provided no matching rows overlay, set under `noMatchingRows` in `overlayComponentParams`. */
export interface NoMatchingRowsOverlayUserParams extends ProvidedOverlayUserParams {}
/** Options for the provided file input overlay, set under `fileInput` in `overlayComponentParams`. */
export interface FileInputOverlayUserParams extends ProvidedOverlayUserParams {}

/**
 * Parameters the grid supplies to the loading overlay.
 * To type the options you set in `overlayComponentParams`, use `OverlayComponentUserParams`.
 */
export interface ILoadingOverlayParams<TData = any, TContext = any> extends AgGridCommon<TData, TContext> {
    /**
     * The default overlay the grid would show in the given state.
     */
    overlayType: 'loading';
}
/**
 * Parameters the grid supplies to the exporting overlay.
 * To type the options you set in `overlayComponentParams`, use `OverlayComponentUserParams`.
 */
export interface IExportingOverlayParams<TData = any, TContext = any> extends AgGridCommon<TData, TContext> {
    /**
     * The default overlay the grid would show in the given state.
     */
    overlayType: 'exporting';
}
/**
 * Parameters the grid supplies to the noRows overlay.
 * To type the options you set in `overlayComponentParams`, use `OverlayComponentUserParams`.
 */
export interface INoRowsOverlayParams<TData = any, TContext = any> extends AgGridCommon<TData, TContext> {
    /**
     * The default overlay the grid would show in the given state.
     */
    overlayType: 'noRows';
}

/**
 * Parameters the grid supplies to the noMatchingRows overlay.
 * To type the options you set in `overlayComponentParams`, use `OverlayComponentUserParams`.
 */
export interface INoMatchingRowsOverlayParams<TData = any, TContext = any> extends AgGridCommon<TData, TContext> {
    /**
     * The default overlay the grid would show in the given state.
     */
    overlayType: 'noMatchingRows';
}

/**
 * Parameters the grid supplies to the fileInput overlay.
 * To type the options you set in `overlayComponentParams`, use `OverlayComponentUserParams`.
 */
export interface IFileInputOverlayParams<TData = any, TContext = any> extends AgGridCommon<TData, TContext> {
    /**
     * The default overlay the grid would show in the given state.
     */
    overlayType: 'fileInput';
}

/**
 * Options for the provided overlays that you set in `gridOptions.overlayComponentParams`, keyed by overlay.
 * Each provided overlay receives the whole object, merged with the grid-supplied fields of its `I…OverlayParams` type.
 */
export interface OverlayComponentUserParams {
    /** Parameters to customise the provided loading overlay. */
    loading?: LoadingOverlayUserParams;
    /** Parameters to customise the provided no-rows overlay. */
    noRows?: NoRowsOverlayUserParams;
    /** Parameters to customise the provided no-matching-rows overlay. */
    noMatchingRows?: NoMatchingRowsOverlayUserParams;
    /** Parameters to customise the provided exporting overlay. */
    exporting?: ExportingOverlayUserParams;
    /** Parameters to customise the provided file drop overlay. */
    fileInput?: FileInputOverlayUserParams;
}

export type IOverlayParams<TData = any, TContext = any> =
    | ILoadingOverlayParams<TData, TContext>
    | IExportingOverlayParams<TData, TContext>
    | INoRowsOverlayParams<TData, TContext>
    | INoMatchingRowsOverlayParams<TData, TContext>
    | IFileInputOverlayParams<TData, TContext>;

export interface IOverlay<
    TData = any,
    TContext = any,
    TParams extends Readonly<IOverlayParams<TData, TContext>> = IOverlayParams<TData, TContext>,
> {
    /**
     * Gets called when the `overlayComponentParams` grid option is updated
     */
    refresh?(params: TParams): void;
}

export interface IOverlayComp<
    TData = any,
    TContext = any,
    TParams extends Readonly<IOverlayParams<TData, TContext>> = IOverlayParams<TData, TContext>,
>
    extends IComponent<TParams>, IOverlay<TData, TContext, TParams> {}

export abstract class OverlayComponent<
    TData = any,
    TContext = any,
    TParams extends Readonly<IOverlayParams<TData, TContext>> = IOverlayParams<TData, TContext>,
>
    extends Component
    implements IOverlayComp<TData, TContext, TParams>
{
    constructor() {
        super();
    }

    public abstract init(params: IOverlayParams): void;
}

export type OverlaySelectorFunc<TData = any, TContext = any> = (
    params: IOverlayParams<TData, TContext>
) => OverlaySelectorResult | undefined;

export interface OverlaySelectorResult {
    /** Equivalent of setting `gridOptions.overlayComponent`. */
    component?: any;
    /** Equivalent of setting `gridOptions.overlayComponentParams` */
    params?: any;
}
