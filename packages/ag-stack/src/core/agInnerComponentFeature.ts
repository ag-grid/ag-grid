import type { AgCoreBeanCollection } from '../interfaces/agCoreBeanCollection';
import type { IComponent } from '../interfaces/iComponent';
import type { IPropertiesService } from '../interfaces/iProperties';
import type { ComponentInstanceClaim } from '../utils/componentInstanceGuard';
import { ComponentInstanceGuard } from '../utils/componentInstanceGuard';
import type { AgPromise } from '../utils/promise';
import { AgAbstractBean } from './agAbstractBean';

/** @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export interface IInnerComponent<TParams> extends IComponent<TParams> {
    refresh?(params: TParams): boolean;
}

/**
 * How to create a user component, and the params to refresh it with.
 * @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time.
 */
export interface InnerComponentDetails<TComp extends IComponent<any>> {
    componentClass: unknown;
    params: any;
    newAgStackInstance(): AgPromise<TComp>;
}

/**
 * What a built-in component supplies to show a user component in one of its elements.
 * @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time.
 */
export interface InnerComponentHost<TComp extends IComponent<any>> {
    /** The user component to show, or `undefined` to show the built-in content. */
    getDetails(): InnerComponentDetails<TComp> | undefined;
    renderFallback(): void;
    /** Shows what stands in while the first user component initialises; defaults to nothing. */
    renderWhileLoading?(): void;
    /** Defaults to making the component the element's only child. */
    attach?(gui: HTMLElement): void;
    /** Runs before a user component is created, including one replacing another. */
    beforeCreate?(): void;
    /** Replaces the component on every refresh, never passing it new params, and destroys the old one first. */
    recreateOnRefresh?: boolean;
}

/**
 * Shows a user component inside one element of a built-in component, or the built-in content when none is
 * configured. Nothing renders until the host calls `refresh`, so the host's state is in place first.
 * A host created in bulk, such as a list row, may skip the feature when no user component is configured.
 * @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time.
 */
export class AgInnerComponentFeature<
    TBeanCollection extends AgCoreBeanCollection<TProperties, TGlobalEvents, TPropertiesService>,
    TProperties,
    TGlobalEvents,
    TPropertiesService extends IPropertiesService<TProperties>,
    TParams,
    TComp extends IInnerComponent<TParams>,
> extends AgAbstractBean<TBeanCollection, TProperties, TGlobalEvents, TPropertiesService> {
    private comp: TComp | null = null;
    private compClass: unknown = null;
    private pendingClaim: ComponentInstanceClaim | null = null;
    private readonly guard = new ComponentInstanceGuard();

    constructor(
        private readonly eTarget: HTMLElement,
        private readonly host: InnerComponentHost<TComp>
    ) {
        super();
    }

    public hasComponent(): boolean {
        return this.comp != null;
    }

    public isPending(): boolean {
        return this.pendingClaim?.isCurrent() ?? false;
    }

    public refresh(): void {
        const host = this.host;
        const details = host.getDetails();
        if (!details) {
            this.destroyComp();
            host.renderFallback();
            return;
        }

        if (host.recreateOnRefresh) {
            this.destroyComp();
        } else if (this.refreshComp(details)) {
            // Cancel any replacement still initialising with older parameters.
            this.guard.invalidate();
            return;
        }

        if (this.comp == null) {
            this.renderWhileLoading();
        }
        this.createComp(details);
    }

    /** Refreshes without creating or removing a component; false when only that would show the current details. */
    public refreshInPlace(): boolean {
        if (this.isPending()) {
            return false;
        }
        const details = this.host.getDetails();
        if (details) {
            return this.refreshComp(details);
        }
        if (this.comp != null) {
            return false;
        }
        this.host.renderFallback();
        return true;
    }

    private refreshComp(details: InnerComponentDetails<TComp>): boolean {
        const comp = this.comp;
        return comp != null && this.compClass === details.componentClass && comp.refresh?.(details.params) === true;
    }

    private renderWhileLoading(): void {
        const host = this.host;
        if (host.renderWhileLoading) {
            host.renderWhileLoading();
            return;
        }
        this.eTarget.replaceChildren();
    }

    private createComp(details: InnerComponentDetails<TComp>): void {
        this.host.beforeCreate?.();
        const claim = this.guard.claim();
        this.pendingClaim = claim;

        details.newAgStackInstance().then((comp) => {
            if (!claim.isCurrent() || !this.isAlive()) {
                this.destroyBean(comp);
                return;
            }
            this.pendingClaim = null;

            if (comp == null) {
                return;
            }

            const oldComp = this.comp;
            this.comp = comp;
            this.compClass = details.componentClass;
            this.attach(comp.getGui());
            this.destroyBean(oldComp);
        });
    }

    private attach(gui: HTMLElement): void {
        const host = this.host;
        if (host.attach) {
            host.attach(gui);
            return;
        }
        const eTarget = this.eTarget;
        eTarget.replaceChildren();
        // A user component may return nothing, which `replaceChildren` would show as text.
        if (gui != null) {
            eTarget.appendChild(gui);
        }
    }

    private destroyComp(): void {
        this.guard.invalidate();
        this.comp = this.destroyBean(this.comp) ?? null;
        this.compClass = null;
    }

    public override destroy(): void {
        this.destroyComp();
        super.destroy();
    }
}
