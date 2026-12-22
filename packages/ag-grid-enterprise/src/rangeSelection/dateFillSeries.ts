import { _parseDateTimeFromString } from 'ag-stack';

import type { AgColumn, DataTypeService } from 'ag-grid-community';

import { fitLine } from './utils';

const DAY_MS = 86_400_000;
const DATE_BASE_TYPES = new Set(['date', 'dateTime', 'dateString', 'dateTimeString']);
const ISO_DATE_PARTS =
    /^(?<year>\d{4})-(?<month>\d{2})-(?<date>\d{2})(?:(?<separator>[T ])(?<hours>\d{2}):(?<minutes>\d{2})(?<afterMinutes>.*))?$/;
const ISO_SECONDS_PARTS = /^(?::(?<seconds>\d{2})(?:\.(?<fraction>\d{1,3})(?!\d))?)?(?<rest>.*)$/;

function isoParts(value: string): Record<string, string> {
    const { afterMinutes, ...parts } = ISO_DATE_PARTS.exec(value)?.groups ?? {};
    return afterMinutes == null ? parts : { ...parts, ...ISO_SECONDS_PARTS.exec(afterMinutes)?.groups };
}

/** Date arithmetic over one kind of fill source, so a series keeps the sources' time of day and shape. */
interface Calendar<T> {
    day(value: T): number;
    shiftDays(value: T, days: number): T;
    same(a: T, b: T): boolean;
    time(value: T): number;
    fromTime(ms: number, like: T): T;
    sameShape(a: T, b: T): boolean;
}

function dayNumber(year: number, monthIndex: number, date: number): number {
    const utc = new Date(0);
    utc.setUTCFullYear(year, monthIndex, date);
    return utc.getTime() / DAY_MS;
}

const localCalendar: Calendar<Date> = {
    day: (value) => dayNumber(value.getFullYear(), value.getMonth(), value.getDate()),
    shiftDays: (value, days) => {
        const shifted = new Date(value);
        shifted.setDate(shifted.getDate() + days);
        return shifted;
    },
    same: (a, b) => a.getTime() === b.getTime(),
    time: (value) => value.getTime(),
    fromTime: (ms) => new Date(ms),
    sameShape: () => true,
};

const pad = (n: number, width = 2) => String(n).padStart(width, '0');

function isoDatePart(utc: Date): string {
    return `${pad(utc.getUTCFullYear(), 4)}-${pad(utc.getUTCMonth() + 1)}-${pad(utc.getUTCDate())}`;
}

/** ISO strings are stepped on their literal fields in UTC, so neither the browser's zone nor DST changes them. */
const isoCalendar: Calendar<string> = {
    day: (value) => {
        const { year, month, date } = isoParts(value);
        return dayNumber(Number(year), Number(month) - 1, Number(date));
    },
    shiftDays: (value, days) => isoDatePart(new Date((isoCalendar.day(value) + days) * DAY_MS)) + value.slice(10),
    same: (a, b) => a === b,
    time: (value) => {
        const { hours, minutes, seconds, fraction = '' } = isoParts(value);
        const ms = Number(fraction.padEnd(3, '0'));
        return (
            isoCalendar.day(value) * DAY_MS +
            Date.UTC(1970, 0, 1, Number(hours), Number(minutes), Number(seconds ?? 0), ms)
        );
    },
    fromTime: (ms, like) => {
        const { separator, seconds, fraction, rest } = isoParts(like);
        // Round to the sources' precision: minutes, seconds or their number of fractional-second digits.
        const unit = seconds == null ? 60_000 : 10 ** (3 - (fraction?.length ?? 0));
        const utc = new Date(Math.round(ms / unit) * unit);
        let time = `${pad(utc.getUTCHours())}:${pad(utc.getUTCMinutes())}`;
        if (seconds != null) {
            time += ':' + pad(utc.getUTCSeconds());
        }
        if (fraction != null) {
            time += '.' + pad(utc.getUTCMilliseconds(), 3).slice(0, fraction.length);
        }
        return `${isoDatePart(utc)}${separator}${time}${rest}`;
    },
    sameShape: (a, b) => {
        const shape = (value: string) => {
            const { separator, seconds, fraction, rest } = isoParts(value);
            return `${separator}${seconds == null}${fraction?.length}${rest}`;
        };
        return shape(a) === shape(b);
    },
};

/**
 * The value at `position` of the line through `sources`. Steps are whole days when every source has the time of day of
 * one of them, so a series keeps its wall-clock time across DST; otherwise elapsed time. `altStep` steps a single
 * source by that many days per cell.
 */
function extrapolate<T>(calendar: Calendar<T>, sources: T[], position: number, altStep?: number): T | undefined {
    const [first] = sources;
    if (altStep != null) {
        return calendar.shiftDays(first, altStep * position);
    }

    const firstDay = calendar.day(first);
    const atDayOf = (candidate: T, source: T) =>
        calendar.same(calendar.shiftDays(candidate, calendar.day(source) - calendar.day(candidate)), source);
    // Only the first source and the first one it does not fit are tried, so the check stays linear.
    const mismatch = sources.find((source) => !atDayOf(first, source));
    const reference =
        mismatch === undefined || sources.every((source) => atDayOf(mismatch, source))
            ? (mismatch ?? first)
            : undefined;
    if (reference) {
        const { m, b } = fitLine(sources.map((source) => calendar.day(source) - firstDay));
        const day = firstDay + Math.round(m * position + b);
        return calendar.shiftDays(reference, day - calendar.day(reference));
    }

    if (!sources.every((source) => calendar.sameShape(source, first))) {
        return undefined;
    }
    const firstTime = calendar.time(first);
    const { m, b } = fitLine(sources.map((source) => calendar.time(source) - firstTime));
    return calendar.fromTime(firstTime + Math.round(m * position + b), first);
}

function isIsoDate(value: string, parser: (value: string) => Date | undefined): boolean {
    const parsed = _parseDateTimeFromString(value);
    const { hours, minutes, seconds } = isoParts(value);
    const validTime = hours == null || (Number(hours) < 24 && Number(minutes) < 60 && Number(seconds ?? 0) < 60);
    return !!parsed && validTime && parser(value)?.getTime() === parsed.getTime();
}

const isValidDate = (value: unknown): value is Date => value instanceof Date && !Number.isNaN(value.getTime());

/**
 * The next fill value for a date-typed column, given the `values` so far of which the first `sourceCount` are selected.
 * Returns `undefined` when the sources are not all dates of the column's type, so the fill copies.
 */
export function getDateFillValue(params: {
    dataTypeSvc:
        | Pick<DataTypeService, 'getDataTypeDefinition' | 'getDateParserFunction' | 'getDateFormatterFunction'>
        | undefined;
    column: AgColumn;
    values: { value: any; column: AgColumn }[];
    sourceCount: number;
    altStep?: number;
}): any {
    const { dataTypeSvc, column, values: filled, sourceCount, altStep } = params;
    if ((altStep != null) !== (sourceCount === 1)) {
        return undefined;
    }
    const definition = dataTypeSvc?.getDataTypeDefinition(column);
    if (!definition || !DATE_BASE_TYPES.has(definition.baseDataType)) {
        return undefined;
    }
    const sources = filled.slice(0, sourceCount);
    if (sources.some((source) => dataTypeSvc!.getDataTypeDefinition(source.column) !== definition)) {
        return undefined;
    }

    const position = filled.length;
    const values = sources.map(({ value }) => value);
    const { baseDataType } = definition;
    if (baseDataType === 'date' || baseDataType === 'dateTime') {
        return values.every(isValidDate) ? extrapolate(localCalendar, values, position, altStep) : undefined;
    }
    if (!values.every((value) => typeof value === 'string')) {
        return undefined;
    }

    const parser = dataTypeSvc!.getDateParserFunction(column);
    if (values.every((value) => isIsoDate(value, parser))) {
        const value = extrapolate(isoCalendar, values, position, altStep);
        return value && isIsoDate(value, parser) ? value : undefined;
    }

    const formatter = dataTypeSvc!.getDateFormatterFunction(column);
    const dates = values.map((value) => parser(value));
    if (!dates.every((date, i) => isValidDate(date) && formatter(date) === values[i])) {
        return undefined;
    }
    const date = extrapolate(localCalendar, dates as Date[], position, altStep);
    return date && formatter(date);
}
