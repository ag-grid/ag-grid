import { Select } from '@ag-website-shared/components/select/Select';

import { type FontStyleValue } from '../../theming/api';
import type { ValueEditorProps } from './ValueEditorProps';

export const FontStyleValueEditor = ({ value, onChange, label }: ValueEditorProps<FontStyleValue>) => {
    const selectedOption = fontStyleOptions.find((o) => o.value === value) || fontStyleOptions[0];

    return (
        <Select
            options={fontStyleOptions}
            value={selectedOption}
            onChange={(newValue) => onChange(newValue.value)}
            triggerAriaLabel={label}
            renderItem={(o) => {
                return <span>{o.label}</span>;
            }}
        />
    );
};

const fontStyleOptions: { label: string; value: FontStyleValue }[] = [
    { label: 'Normal', value: 'normal' },
    { label: 'Italic', value: 'italic' },
    { label: 'Oblique', value: 'oblique' },
];
