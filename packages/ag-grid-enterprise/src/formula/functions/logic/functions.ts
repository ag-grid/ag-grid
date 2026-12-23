import { _parseDateTimeFromString } from 'ag-stack';

import type { FormulaFunctionParams } from 'ag-grid-community';

import { FormulaError } from '../../ast/utils';
import { StringDate, take } from '../utils';

function toDate(value: unknown): Date | undefined {
    if (value instanceof StringDate) {
        return value.date;
    }
    return value instanceof Date ? value : undefined;
}

/**
 * A pair compares by time when both sides hold a date, or when one does and the other is ISO date text.
 * Any other pair compares as it is, a string-date cell by its text.
 */
function takeComparable(values: Iterable<unknown>, name: string): [any, any] {
    const [a, b] = take(values, name, 2);
    const rawA = a instanceof StringDate ? a.text : a;
    const rawB = b instanceof StringDate ? b.text : b;
    let dateA = toDate(a);
    let dateB = toDate(b);
    if (dateA && typeof rawB === 'string') {
        dateB ??= _parseDateTimeFromString(rawB) ?? undefined;
    } else if (dateB && typeof rawA === 'string') {
        dateA ??= _parseDateTimeFromString(rawA) ?? undefined;
    }
    return dateA && dateB ? [dateA.getTime(), dateB.getTime()] : [rawA, rawB];
}

export const EQUALS = ({ values }: FormulaFunctionParams): boolean => {
    const [a, b] = takeComparable(values, 'EQUALS');
    return a === b;
};

export const NOT_EQUALS = ({ values }: FormulaFunctionParams): boolean => {
    const [a, b] = takeComparable(values, 'NOT_EQUALS');
    return a !== b;
};

export const GT = ({ values }: FormulaFunctionParams): boolean => {
    const [a, b] = takeComparable(values, 'GT');
    return a > b;
};

export const GTE = ({ values }: FormulaFunctionParams): boolean => {
    const [a, b] = takeComparable(values, 'GTE');
    return a >= b;
};

export const LT = ({ values }: FormulaFunctionParams): boolean => {
    const [a, b] = takeComparable(values, 'LT');
    return a < b;
};

export const LTE = ({ values }: FormulaFunctionParams): boolean => {
    const [a, b] = takeComparable(values, 'LTE');
    return a <= b;
};

export const IF = ({ values }: FormulaFunctionParams): unknown => {
    const [cond, valTrue, valFalse] = take(values, 'IF', 3);
    return cond ? valTrue : valFalse;
};

/** A Date always displaces text and text never displaces a Date; otherwise `ordered` decides. */
function isBetter(v: unknown, best: unknown, ordered: boolean): boolean {
    if (v instanceof Date && typeof best === 'string') {
        return true;
    }
    if (typeof v === 'string' && best instanceof Date) {
        return false;
    }
    return ordered;
}

/**
 * Treated as logic as excel allows any values to be compared, not just numbers
 */
export const MIN = ({ values }: FormulaFunctionParams): any => {
    let best = null;
    for (const v of values) {
        if (v == null) {
            continue;
        }
        if (best === null || isBetter(v, best, v < best)) {
            best = v;
        }
    }
    if (best === null) {
        throw new FormulaError(68);
    }
    return best;
};

/**
 * Treated as logic as excel allows any values to be compared, not just numbers
 */
export const MAX = ({ values }: FormulaFunctionParams): any => {
    let best = null;
    for (const v of values) {
        if (v == null) {
            continue;
        }
        if (best === null || isBetter(v, best, v > best)) {
            best = v;
        }
    }
    if (best === null) {
        throw new FormulaError(69);
    }
    return best;
};
