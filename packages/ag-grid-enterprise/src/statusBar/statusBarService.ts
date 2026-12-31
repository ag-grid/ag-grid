import type { IStatusPanelComp, NamedBean } from 'ag-grid-community';
import { BeanStub } from 'ag-grid-community';

export class StatusBarService extends BeanStub implements NamedBean {
    beanName = 'statusBarSvc' as const;

    private readonly comps: Map<string, IStatusPanelComp> = new Map();

    public registerStatusPanel(key: string, component: IStatusPanelComp): void {
        this.comps.set(key, component);
    }

    public unregisterAllComponents(): void {
        this.comps.clear();
    }

    public getStatusPanel(key: string): IStatusPanelComp {
        return this.comps.get(key)!;
    }

    public override destroy(): void {
        this.unregisterAllComponents();
        super.destroy();
    }
}
