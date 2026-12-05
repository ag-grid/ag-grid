import type { BorderValue, ColorValue, LengthValue, Part, ShadowValue } from 'ag-stack';
import { accentColor, backgroundColor, createPart, foregroundBackgroundMix, foregroundMix } from 'ag-stack';

import inputStyleBaseCSS from './input-style-base.css';
import inputStyleBorderedCSS from './input-style-bordered.css';
import inputStyleUnderlinedCSS from './input-style-underlined.css';

export type InputStyleParams = {
    /**
     * Background color for text inputs
     */
    inputBackgroundColor: ColorValue;

    /**
     * Border around text inputs (or underneath, if using the underlined input style)
     */
    inputBorder: BorderValue;

    /**
     * Corner radius of text inputs
     */
    inputBorderRadius: LengthValue;

    /**
     * Background color for disabled text inputs
     */
    inputDisabledBackgroundColor: ColorValue;

    /**
     * Border around disabled text inputs (or underneath, if using the underlined input style)
     */
    inputDisabledBorder: BorderValue;

    /**
     * Color of text within disabled text inputs
     */
    inputDisabledTextColor: ColorValue;

    /**
     * Background color for read-only floating filter inputs, which show a filter that can't be edited in place
     */
    inputReadOnlyBackgroundColor: ColorValue;

    /**
     * Border around read-only floating filter inputs (or underneath, if using the underlined input style)
     */
    inputReadOnlyBorder: BorderValue;

    /**
     * Color of text within read-only floating filter inputs
     */
    inputReadOnlyTextColor: ColorValue;

    /**
     * Background color for focussed text inputs
     */
    inputFocusBackgroundColor: ColorValue;

    /**
     * Border around focussed text inputs (or underneath, if using the underlined input style)
     */
    inputFocusBorder: BorderValue;

    /**
     * Shadow around focussed text inputs
     */
    inputFocusShadow: ShadowValue;

    /**
     * Color of text within focussed text inputs
     */
    inputFocusTextColor: ColorValue;

    /**
     * Minimum height of text inputs
     */
    inputHeight: LengthValue;

    /**
     * Background color for text inputs in an invalid state
     */
    inputInvalidBackgroundColor: ColorValue;

    /**
     * Border around text inputs in an invalid state (or underneath, if using the underlined input style)
     */
    inputInvalidBorder: BorderValue;

    /**
     * Color of text within text inputs in an invalid state
     */
    inputInvalidTextColor: ColorValue;

    /**
     * Padding at the start of text in text inputs. In inline text and number cell editors the text instead starts in line with the cell value, using `cellHorizontalPadding`.
     */
    inputPaddingStart: LengthValue;

    /**
     * Color of text within text inputs
     */
    inputTextColor: ColorValue;

    /**
     * Color of placeholder text in empty inputs describing the purpose of the input e.g. "Search..."
     */
    inputPlaceholderTextColor: ColorValue;

    /**
     * Color of icons within text inputs, such as the search icon in search inputs and the toolbar's Quick Filter and Find inputs
     */
    inputIconColor: ColorValue;

    /**
     * Border around buttons with attached dropdown menus (e.g. select fields)
     */
    pickerButtonBorder: BorderValue;

    /**
     * Corner radius of buttons with attached dropdown menus (e.g. select fields)
     */
    pickerButtonBorderRadius: LengthValue;

    /**
     * Border around buttons with attached dropdown menus (e.g. select fields) when focussed
     */
    pickerButtonFocusBorder: BorderValue;

    /**
     * Background color for buttons with attached dropdown menus (e.g. select fields)
     */
    pickerButtonBackgroundColor: ColorValue;

    /**
     * Background color for buttons with attached dropdown menus (e.g. select fields) when focussed
     */
    pickerButtonFocusBackgroundColor: ColorValue;

    /**
     * Border around dropdown menus attached to buttons (e.g. select fields)
     */
    pickerListBorder: BorderValue;

    /**
     * Background color for dropdown menus attached to buttons (e.g. select fields)
     */
    pickerListBackgroundColor: ColorValue;

    /**
     * Size of thumb (the draggable item) in color picker popup
     */
    colorPickerThumbSize: LengthValue;

    /**
     * Size of track in color picker popup
     */
    colorPickerTrackSize: LengthValue;

    /**
     * Border width of thumb (the draggable item) in color picker popup
     */
    colorPickerThumbBorderWidth: LengthValue;

    /**
     * Border radius of track in color picker popup
     */
    colorPickerTrackBorderRadius: LengthValue;

    /**
     * Border radius of selected/recent colors in color picker
     */
    colorPickerColorBorderRadius: LengthValue;

    /**
     * Border radius of the color picker popup
     */
    colorPickerDialogBorderRadius: LengthValue;

    /**
     * Height of the track of slider inputs, such as those in the integrated charts settings panel
     */
    sliderTrackSize: LengthValue;

    /**
     * Border radius of the track of slider inputs
     */
    sliderTrackBorderRadius: LengthValue;

    /**
     * Color of the track of slider inputs
     */
    sliderTrackColor: ColorValue;

    /**
     * Color of the track of slider inputs while the thumb is being dragged
     */
    sliderTrackActiveColor: ColorValue;

    /**
     * Size of the thumb (the draggable handle) of slider inputs
     */
    sliderThumbSize: LengthValue;

    /**
     * Background color of the thumb (the draggable handle) of slider inputs
     */
    sliderThumbBackgroundColor: ColorValue;

    /**
     * Border of the thumb (the draggable handle) of slider inputs
     */
    sliderThumbBorder: BorderValue;

    /**
     * Border of the thumb (the draggable handle) of slider inputs when focussed
     */
    sliderThumbFocusBorder: BorderValue;

    /**
     * Shadow around the thumb (the draggable handle) of slider inputs when focussed
     */
    sliderThumbFocusShadow: ShadowValue;
};

const baseParams: InputStyleParams = {
    inputBackgroundColor: 'transparent',
    inputBorder: false,
    inputBorderRadius: 0,
    inputTextColor: {
        ref: 'textColor',
    },
    inputPlaceholderTextColor: {
        ref: 'inputTextColor',
        mix: 0.5,
    },
    inputPaddingStart: 0,
    inputHeight: {
        calc: 'max(iconSize, fontSize) + spacing * 2',
    },
    inputFocusBackgroundColor: {
        ref: 'inputBackgroundColor',
    },
    inputFocusBorder: {
        ref: 'inputBorder',
    },
    inputFocusShadow: 'none',
    inputFocusTextColor: {
        ref: 'inputTextColor',
    },
    inputDisabledBackgroundColor: {
        ref: 'inputBackgroundColor',
    },
    inputDisabledBorder: {
        ref: 'inputBorder',
    },
    inputDisabledTextColor: {
        ref: 'inputTextColor',
    },
    inputReadOnlyBackgroundColor: {
        ref: 'inputBackgroundColor',
    },
    inputReadOnlyBorder: {
        ref: 'inputBorder',
    },
    inputReadOnlyTextColor: {
        ref: 'inputTextColor',
    },
    inputInvalidBackgroundColor: {
        ref: 'inputBackgroundColor',
    },
    inputInvalidBorder: {
        ref: 'inputBorder',
    },
    inputInvalidTextColor: {
        ref: 'inputTextColor',
    },
    inputIconColor: {
        ref: 'inputTextColor',
        mix: 0.5,
    },
    pickerButtonBorder: false,
    pickerButtonBorderRadius: { ref: 'borderRadius' },
    pickerButtonFocusBorder: { ref: 'inputFocusBorder' },
    pickerButtonBackgroundColor: { ref: 'backgroundColor' },
    pickerButtonFocusBackgroundColor: { ref: 'backgroundColor' },
    pickerListBorder: false,
    pickerListBackgroundColor: { ref: 'backgroundColor' },
    colorPickerThumbSize: 18,
    colorPickerTrackSize: 12,
    colorPickerThumbBorderWidth: 3,
    colorPickerTrackBorderRadius: 12,
    colorPickerColorBorderRadius: 4,
    colorPickerDialogBorderRadius: 5,
    sliderTrackSize: 3,
    sliderTrackBorderRadius: 10,
    sliderTrackColor: { ref: 'borderColor' },
    sliderTrackActiveColor: accentColor,
    sliderThumbSize: { ref: 'iconSize' },
    sliderThumbBackgroundColor: backgroundColor,
    sliderThumbBorder: true,
    sliderThumbFocusBorder: { color: accentColor },
    sliderThumbFocusShadow: { ref: 'focusShadow' },
};

const makeInputStyleBaseTreeShakeable = () =>
    createPart<InputStyleParams>({
        feature: 'inputStyle',
        params: baseParams,
        css: inputStyleBaseCSS,
    });

export const inputStyleBase: Part<InputStyleParams> = /*#__PURE__*/ makeInputStyleBaseTreeShakeable();

const makeInputStyleBorderedTreeShakeable = () =>
    createPart<InputStyleParams>({
        feature: 'inputStyle',
        params: {
            ...baseParams,
            inputBackgroundColor: backgroundColor,
            inputBorder: true,
            inputBorderRadius: {
                ref: 'borderRadius',
            },
            inputPaddingStart: {
                ref: 'spacing',
            },
            inputFocusBorder: {
                color: accentColor,
            },
            inputFocusShadow: {
                ref: 'focusShadow',
            },
            inputDisabledBackgroundColor: foregroundBackgroundMix(0.06),
            inputDisabledTextColor: {
                ref: 'textColor',
                mix: 0.5,
            },
            inputReadOnlyBackgroundColor: foregroundBackgroundMix(0.03),
            inputInvalidBorder: {
                color: { ref: 'invalidColor' },
            },
            pickerButtonBorder: true,
            pickerListBorder: true,
        },
        css: () => inputStyleBaseCSS + inputStyleBorderedCSS,
    });

export const inputStyleBordered: Part<InputStyleParams> = /*#__PURE__*/ makeInputStyleBorderedTreeShakeable();

const makeInputStyleUnderlinedTreeShakeable = () =>
    createPart<InputStyleParams>({
        feature: 'inputStyle',
        params: {
            ...baseParams,
            inputBackgroundColor: 'transparent',
            inputBorder: {
                width: 2,
                color: foregroundMix(0.3),
            },
            inputPaddingStart: {
                ref: 'spacing',
            },
            inputFocusBorder: 'solid 2px var(--ag-accent-color)',
            inputDisabledTextColor: {
                ref: 'textColor',
                mix: 0.5,
            },
            inputDisabledBorder: 'solid 1px var(--ag-border-color)',
            inputReadOnlyBackgroundColor: foregroundBackgroundMix(0.03),
            inputInvalidBorder: {
                width: 2,
                color: {
                    ref: 'invalidColor',
                    mix: 0.3,
                },
            },
        },
        css: () => inputStyleBaseCSS + inputStyleUnderlinedCSS,
    });

export const inputStyleUnderlined: Part<InputStyleParams> = /*#__PURE__*/ makeInputStyleUnderlinedTreeShakeable();
