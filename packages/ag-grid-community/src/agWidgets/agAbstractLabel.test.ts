import type { BeanCollection } from '../context/context';
import type { AgEventTypeParams } from '../events';
import type { GridOptionsWithDefaults } from '../gridOptionsDefault';
import type { GridOptionsService } from '../gridOptionsService';
import type { AgGridCommon } from '../interfaces/iCommon';
import type { AgComponentSelectorType } from '../widgets/component';
import { AgAbstractLabel } from './agAbstractLabel';

class TestLabel extends AgAbstractLabel<
    BeanCollection,
    GridOptionsWithDefaults,
    AgEventTypeParams,
    AgGridCommon<unknown, unknown>,
    GridOptionsService,
    AgComponentSelectorType
> {
    public readonly eLabel: HTMLElement = document.createElement('label');

    constructor() {
        super(undefined, { tag: 'div' });
    }

    public refresh(): void {
        this.refreshLabel();
    }
}

function createLabel(label: string): { comp: TestLabel; eLabel: HTMLElement } {
    const comp = new TestLabel();
    comp.postConstruct();
    comp.setLabel(label);
    return { comp, eLabel: comp.eLabel };
}

describe('AgAbstractLabel.setLabelAriaHidden', () => {
    test('a shown label is exposed to assistive technology by default', () => {
        const { eLabel } = createLabel('Name');

        expect(eLabel.getAttribute('aria-hidden')).toBe('false');
    });

    test('keeps the label hidden from assistive technology across label refreshes', () => {
        const { comp, eLabel } = createLabel('Name');

        comp.setLabelAriaHidden(true);
        expect(eLabel.getAttribute('aria-hidden')).toBe('true');

        comp.setLabel('Other');
        comp.setLabelSeparator(':');
        comp.refresh();
        expect(eLabel.getAttribute('aria-hidden')).toBe('true');
        expect(eLabel.classList.contains('ag-hidden')).toBe(false);
    });

    test('turning it off restores the displayed state', () => {
        const { comp, eLabel } = createLabel('Name');

        comp.setLabelAriaHidden(true);
        comp.setLabelAriaHidden(false);
        expect(eLabel.getAttribute('aria-hidden')).toBe('false');

        comp.setLabel('');
        expect(eLabel.getAttribute('aria-hidden')).toBe('true');
    });
});
