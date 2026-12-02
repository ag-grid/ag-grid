import type { Bean } from '../../../context/bean';

export interface FloatingFilterInputParams {
    ariaLabel: string;
    autoComplete?: boolean | string;
    placeholder?: string;
    clearButton: boolean;
}

export interface FloatingFilterInputService extends Bean {
    setupGui(parentElement: HTMLElement): void;
    setEditable(editable: boolean): void;
    isFocused(): boolean;
    getValue(): string | null | undefined;
    getInputElement(): HTMLInputElement;
    /** The text as typed, which `getValue` drops once the input calls it invalid. */
    getInputText(): string;
    setValue(value: string | null | undefined, silent?: boolean): void;
    setValueChangedListener(listener: (e: KeyboardEvent) => void): void;
    setValueClearedListener(listener: () => void): void;
    setParams(params: FloatingFilterInputParams): void;
    setAriaLabel(ariaLabel: string): void;
}
