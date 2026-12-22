import { _isFiniteNumber } from 'ag-grid-community';

import { FormulaError } from '../../ast/utils';

const MS_PER_DAY = 24 * 60 * 60 * 1000;

/** Days since 1970-01-01 of the date's local calendar date and time of day, so whole days stay whole across DST. */
function daysFromDate(d: Date): number {
    // Setters, not `Date.UTC`, which maps years 0-99 to 1900-1999.
    const wallClock = new Date(0);
    wallClock.setUTCFullYear(d.getFullYear(), d.getMonth(), d.getDate());
    const startOfDay = new Date(d);
    startOfDay.setHours(0, 0, 0, 0);
    if (d.getTime() === startOfDay.getTime()) {
        // Where DST skips midnight the day starts at 01:00, which still counts as a whole day.
        return wallClock.getTime() / MS_PER_DAY;
    }
    wallClock.setUTCHours(d.getHours(), d.getMinutes(), d.getSeconds(), d.getMilliseconds());
    return wallClock.getTime() / MS_PER_DAY;
}

/** The local date and time `n` days after 1970-01-01, rounded to the millisecond. */
export function dateFromDays(n: number): Date {
    const wallClock = new Date(Math.round(n * MS_PER_DAY));
    const d = new Date(0);
    d.setFullYear(wallClock.getUTCFullYear(), wallClock.getUTCMonth(), wallClock.getUTCDate());
    d.setHours(
        wallClock.getUTCHours(),
        wallClock.getUTCMinutes(),
        wallClock.getUTCSeconds(),
        wallClock.getUTCMilliseconds()
    );
    return d;
}

export function isDateValue(v: unknown): v is Date {
    return v instanceof Date;
}

/** Convert a value to a finite number, allowing numeric strings; else throw. */
export function coerceFiniteNumber(fname: string, v: unknown): number {
    if (typeof v === 'bigint') {
        const asNumber = Number(v);
        if (Number.isFinite(asNumber)) {
            return asNumber;
        }
        throw new FormulaError(48, [fname]);
    }
    if (_isFiniteNumber(v)) {
        return v;
    }

    if (isDateValue(v)) {
        return daysFromDate(v); // dates are treated as days when adding
    }

    if (typeof v === 'boolean') {
        return v ? 1 : 0;
    }

    if (typeof v === 'string') {
        const n = Number(v.trim());
        if (Number.isFinite(n)) {
            return n;
        }
    }

    throw new FormulaError(48, [fname]);
}

/** Convert a value to a finite number or bigint, allowing numeric strings. */
export function coerceFiniteNumberOrBigInt(fname: string, v: unknown): number | bigint {
    if (typeof v === 'bigint') {
        return v;
    }
    return coerceFiniteNumber(fname, v);
}

export function coerceBigInt(fname: string, v: number | bigint): bigint {
    if (typeof v === 'bigint') {
        return v;
    }
    if (!Number.isFinite(v) || !Number.isInteger(v)) {
        throw new FormulaError(49, [fname]);
    }
    return BigInt(v);
}
