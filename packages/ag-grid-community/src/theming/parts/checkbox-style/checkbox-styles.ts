import type { ColorValue, ImageValue, LengthValue, Part, ShadowValue } from 'ag-stack';
import { accentColor, backgroundColor, createPart, foregroundBackgroundMix } from 'ag-stack';

import checkboxStyleDefaultCSS from './checkbox-style-default.css';

export type CheckboxStyleParams = {
    /**
     * Border radius for checkboxes
     */
    checkboxBorderRadius: LengthValue;

    /**
     * Border width for checkboxes
     */
    checkboxBorderWidth: LengthValue;

    /**
     * Width and height of checkboxes and radio buttons
     */
    checkboxSize: LengthValue;

    /**
     * Background color of a checked checkbox
     */
    checkboxCheckedBackgroundColor: ColorValue;

    /**
     * Border color of a checked checkbox
     */
    checkboxCheckedBorderColor: ColorValue;

    /**
     * The color of the check mark on checked checkboxes.
     */
    checkboxCheckedShapeColor: ColorValue;

    /**
     * An image defining the shape of the check mark on checked checkboxes.
     */
    checkboxCheckedShapeImage: ImageValue;

    /**
     * Shadow around a checked checkbox when focussed
     */
    checkboxCheckedFocusShadow: ShadowValue;

    /**
     * Background color of an indeterminate checkbox
     */
    checkboxIndeterminateBackgroundColor: ColorValue;

    /**
     * Border color of an indeterminate checkbox
     */
    checkboxIndeterminateBorderColor: ColorValue;

    /**
     * The color of the dash mark on indeterminate checkboxes
     */
    checkboxIndeterminateShapeColor: ColorValue;

    /**
     * An image defining the shape of the dash mark on indeterminate checkboxes
     */
    checkboxIndeterminateShapeImage: ImageValue;

    /**
     * Background color of an unchecked checkbox
     */
    checkboxUncheckedBackgroundColor: ColorValue;

    /**
     * Border color of an unchecked checkbox
     */
    checkboxUncheckedBorderColor: ColorValue;

    /**
     * An image defining the shape of the mark on checked radio buttons
     */
    radioCheckedShapeImage: ImageValue;

    /**
     * Background color of a checked checkbox within selected grid rows
     */
    selectedRowCheckboxCheckedBackgroundColor: ColorValue;

    /**
     * Border color of a checked checkbox within selected grid rows
     */
    selectedRowCheckboxCheckedBorderColor: ColorValue;

    /**
     * The color of the check mark on checked checkboxes within selected grid rows
     */
    selectedRowCheckboxCheckedShapeColor: ColorValue;

    /**
     * Background color of an unchecked checkbox within selected grid rows
     */
    selectedRowCheckboxUncheckedBackgroundColor: ColorValue;

    /**
     * Border color of an unchecked checkbox within selected grid rows
     */
    selectedRowCheckboxUncheckedBorderColor: ColorValue;

    /**
     * Background color of an indeterminate checkbox within selected grid rows
     */
    selectedRowCheckboxIndeterminateBackgroundColor: ColorValue;

    /**
     * Border color of an indeterminate checkbox within selected grid rows
     */
    selectedRowCheckboxIndeterminateBorderColor: ColorValue;

    /**
     * The color of the dash on indeterminate checkboxes within selected grid rows
     */
    selectedRowCheckboxIndeterminateShapeColor: ColorValue;
};

const makeCheckboxStyleDefaultTreeShakeable = () =>
    createPart<CheckboxStyleParams>({
        feature: 'checkboxStyle',
        params: {
            checkboxBorderWidth: 1,
            checkboxSize: { ref: 'iconSize' },
            checkboxBorderRadius: {
                ref: 'borderRadius',
            },
            checkboxUncheckedBackgroundColor: backgroundColor,
            checkboxUncheckedBorderColor: foregroundBackgroundMix(0.3),
            checkboxCheckedBackgroundColor: accentColor,
            checkboxCheckedBorderColor: { ref: 'checkboxCheckedBackgroundColor' },
            checkboxCheckedShapeImage: {
                svg: '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="7" fill="none"><path stroke="#000" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.75" d="M1 3.5 3.5 6l5-5"/></svg>',
            },
            checkboxCheckedShapeColor: backgroundColor,
            checkboxCheckedFocusShadow: { ref: 'focusShadow' },
            checkboxIndeterminateBackgroundColor: foregroundBackgroundMix(0.3),
            checkboxIndeterminateBorderColor: { ref: 'checkboxIndeterminateBackgroundColor' },
            checkboxIndeterminateShapeImage: {
                svg: '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="2" fill="none"><rect width="10" height="2" fill="#000" rx="1"/></svg>',
            },
            checkboxIndeterminateShapeColor: backgroundColor,
            radioCheckedShapeImage: {
                svg: '<svg xmlns="http://www.w3.org/2000/svg" width="6" height="6" fill="none"><circle cx="3" cy="3" r="3" fill="#000"/></svg>',
            },
            selectedRowCheckboxCheckedBackgroundColor: { ref: 'checkboxCheckedBackgroundColor' },
            selectedRowCheckboxCheckedBorderColor: { ref: 'checkboxCheckedBorderColor' },
            selectedRowCheckboxCheckedShapeColor: { ref: 'checkboxCheckedShapeColor' },
            selectedRowCheckboxUncheckedBackgroundColor: { ref: 'checkboxUncheckedBackgroundColor' },
            selectedRowCheckboxUncheckedBorderColor: { ref: 'checkboxUncheckedBorderColor' },
            selectedRowCheckboxIndeterminateBackgroundColor: { ref: 'checkboxIndeterminateBackgroundColor' },
            selectedRowCheckboxIndeterminateBorderColor: { ref: 'checkboxIndeterminateBorderColor' },
            selectedRowCheckboxIndeterminateShapeColor: { ref: 'checkboxIndeterminateShapeColor' },
        },
        css: checkboxStyleDefaultCSS,
    });

export const checkboxStyleDefault: Part<CheckboxStyleParams> = /*#__PURE__*/ makeCheckboxStyleDefaultTreeShakeable();
