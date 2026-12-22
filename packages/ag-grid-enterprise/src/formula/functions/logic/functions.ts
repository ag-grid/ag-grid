import { _parseDateTimeFromString } from 'ag-stack';

import type { FormulaFunctionParams } from 'ag-grid-community';

import { FormulaError } from '../../ast/utils';
import { take } from '../utils';

function dateTime(value: unknown): number | undefined {
    if (value instanceof Date) {
        return value.getTime();
    }
    return typeof value === 'string' ? _parseDateTimeFromString(value)?.getTime() : undefined;
}

/** A Date compares by time against another Date or a date-like string; other pairs compare as they are. */
function takeComparable(values: Iterable<unknown>, name: string): [any, any] {
    const pair = take(values, name, 2);
    const [a, b] = pair;
    if (!(a instanceof Date) && !(b instanceof Date)) {
        return pair;
    }
    const aTime = dateTime(a);
    const bTime = dateTime(b);
    return aTime === undefined || bTime === undefined ? pair : [aTime, bTime];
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
