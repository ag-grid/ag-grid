export type {
    BorderStyleValue,
    BorderValue,
    ColorSchemeValue,
    ColorValue,
    DurationValue,
    FontFamilyValue,
    FontStyleValue,
    FontWeightValue,
    ImageValue,
    LengthValue,
    ScaleValue,
    ScrollbarWidthValue,
    ShadowValue,
    TextDecorationValue,
} from 'ag-stack';
export { getParamType, paramValueToCss } from 'ag-stack';

export type ParamType =
    | 'colorScheme'
    | 'color'
    | 'length'
    | 'scale'
    | 'ratio'
    | 'borderStyle'
    | 'border'
    | 'shadow'
    | 'image'
    | 'fontFamily'
    | 'fontWeight'
    | 'fontStyle'
    | 'duration'
    | 'scrollbarWidth'
    | 'backdropFilter'
    | 'textDecoration';
