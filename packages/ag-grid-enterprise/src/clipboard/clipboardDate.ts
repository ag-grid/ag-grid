import { _parseDateTimeFromString, _parseDateTimeInstant, _serialiseDate } from 'ag-stack';

const LOSSLESS_DATE_REGEXP = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}[+-]\d{2}:\d{2}$/;

const padTwo = (value: number): string => String(value).padStart(2, '0');

/** Local time as `yyyy-mm-ddThh:mm:ss.SSS±hh:mm`, or `null` when its year is not 0 to 9999. */
function serialiseLossless(date: Date): string | null {
    const year = date.getFullYear();
    if (year < 0 || year > 9999) {
        return null;
    }
    const offset = -Math.round(date.getTimezoneOffset());
    const local = new Date(date.getTime() + offset * 60_000).toISOString().slice(0, -1);
    const absOffset = Math.abs(offset);
    const text = `${local}${offset < 0 ? '-' : '+'}${padTwo(Math.floor(absOffset / 60))}:${padTwo(absOffset % 60)}`;
    // rounding a historic offset can move the first seconds of year 0 into year -1
    return LOSSLESS_DATE_REGEXP.test(text) ? text : null;
}

/** `text` when it is not the data type's own text for `date` or pastes back to the same instant, otherwise lossless text. */
export function getDateCopyText(date: Date, text: string, includeTime: boolean): string {
    if (text !== _serialiseDate(date, includeTime) || _parseDateTimeFromString(text)?.getTime() === date.getTime()) {
        return text;
    }
    return serialiseLossless(date) ?? text;
}

/** The Date written by `getDateCopyText` in its lossless form, or `null` for any other text. */
export function parseLosslessDateText(text: unknown): Date | null {
    if (typeof text !== 'string' || !LOSSLESS_DATE_REGEXP.test(text)) {
        return null;
    }
    const instant = _parseDateTimeInstant(text);
    return Number.isNaN(instant) ? null : new Date(instant);
}
