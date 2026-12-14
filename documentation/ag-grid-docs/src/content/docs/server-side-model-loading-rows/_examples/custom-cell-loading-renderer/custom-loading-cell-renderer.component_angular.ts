import { ChangeDetectionStrategy, Component } from '@angular/core';

@Component({
    standalone: true,
    changeDetection: ChangeDetectionStrategy.OnPush,
    template: `<span class="ag-icon ag-icon-loading" role="presentation" unselectable="on"></span>`,
})
export class CustomLoadingCellRenderer {
    agInit(): void {}
}
