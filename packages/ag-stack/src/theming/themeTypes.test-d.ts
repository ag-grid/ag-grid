import { describe, expectTypeOf, it } from 'vitest';

import type {
    BackdropFilterValue,
    FontStyleValue,
    LengthValue,
    TextDecorationValue,
    WithParamTypes,
} from './themeTypes';

describe('TextDecorationValue', () => {
    it('is the type of params named with a TextDecoration suffix', () => {
        expectTypeOf<WithParamTypes<{ findMatchTextDecoration: unknown }>>().toEqualTypeOf<{
            findMatchTextDecoration: TextDecorationValue;
        }>();
    });

    it('accepts strings, booleans, references and objects', () => {
        expectTypeOf<'underline double 2px'>().toExtend<TextDecorationValue>();
        expectTypeOf<false>().toExtend<TextDecorationValue>();
        expectTypeOf<{ ref: 'otherParam' }>().toExtend<TextDecorationValue>();
        expectTypeOf<{
            style: 'double';
            thickness: 2;
            color: { ref: 'accentColor' };
        }>().toExtend<TextDecorationValue>();
    });

    it('rejects a bare length', () => {
        expectTypeOf<8>().not.toExtend<TextDecorationValue>();
    });
});

describe('FontStyleValue', () => {
    it('is the type of params named with a FontStyle suffix', () => {
        expectTypeOf<WithParamTypes<{ headerFontStyle: unknown }>>().toEqualTypeOf<{
            headerFontStyle: FontStyleValue;
        }>();
    });

    it('accepts font-style keywords and references only', () => {
        expectTypeOf<'italic'>().toExtend<FontStyleValue>();
        expectTypeOf<{ ref: 'otherParam' }>().toExtend<FontStyleValue>();
        expectTypeOf<'bold'>().not.toExtend<FontStyleValue>();
    });
});

describe('BackdropFilterValue', () => {
    it('is the type of params named with a BackdropFilter suffix', () => {
        expectTypeOf<WithParamTypes<{ widgetBackdropFilter: unknown }>>().toEqualTypeOf<{
            widgetBackdropFilter: BackdropFilterValue;
        }>();
        expectTypeOf<WithParamTypes<{ widgetPadding: unknown }>>().toEqualTypeOf<{ widgetPadding: LengthValue }>();
    });

    it('accepts backdrop-filter strings and param references', () => {
        expectTypeOf<'none'>().toExtend<BackdropFilterValue>();
        expectTypeOf<'blur(4px) saturate(1.5)'>().toExtend<BackdropFilterValue>();
        expectTypeOf<{ ref: 'otherParam' }>().toExtend<BackdropFilterValue>();
    });

    it('accepts a list of single filter functions', () => {
        expectTypeOf<[]>().toExtend<BackdropFilterValue>();
        expectTypeOf<
            [{ blur: 8 }, { saturate: '150%' }, { brightness: { calc: 'spacing * 2' } }]
        >().toExtend<BackdropFilterValue>();
    });

    it('rejects length-only forms and unknown functions', () => {
        expectTypeOf<8>().not.toExtend<BackdropFilterValue>();
        expectTypeOf<{ calc: 'spacing * 2' }>().not.toExtend<BackdropFilterValue>();
        expectTypeOf<[{ hueRotate: 90 }]>().not.toExtend<BackdropFilterValue>();
    });
});
