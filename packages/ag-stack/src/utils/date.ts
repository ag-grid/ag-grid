import { _defaultComparator } from './generic';

const DATE_TIME_SEPARATOR = 'T';

/** Spaces are allowed for legacy reasons to support date filter models */
const DATE_TIME_SEPARATOR_REGEXP = new RegExp(`[${DATE_TIME_SEPARATOR} ]`);

/**
 * Validates the whole string so a date-like prefix on otherwise non-date content
 * (e.g. `2025-05-23T11-08-35.rtf`) is rejected. The optional time portion must be
 * well-shaped `HH:MM` with optional seconds, fractional seconds and timezone; range
 * is checked downstream.
 */
const DATE_TIME_REGEXP = new RegExp(
    String.raw`^\d{4}-\d{2}-\d{2}([${DATE_TIME_SEPARATOR} ]\d{2}:\d{2}(:\d{2})?(\.\d+)?(Z|[+-]\d{2}(:?\d{2})?)?)?$`
);

function _padStartWidthZeros(value: number, totalStringSize: number): string {
    return value.toString().padStart(totalStringSize, '0');
}

/**
 * Serialises a Date to a string of format `yyyy-MM-ddTHH:mm:ss`.
 * An alternative separator can be provided to be used instead of hyphens.
 * @param date The date to serialise
 * @param includeTime Whether to include the time in the serialised string
 * @param separator The separator to use between date and time parts (default 'T')
 * @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time.
 */

export function _serialiseDate(date: Date | null, includeTime = true, separator = DATE_TIME_SEPARATOR): string | null {
    if (!date) {
        return null;
    }

    let serialised = [
        _padStartWidthZeros(date.getFullYear(), 4),
        _padStartWidthZeros(date.getMonth() + 1, 2),
        _padStartWidthZeros(date.getDate(), 2),
    ].join('-');

    if (includeTime) {
        serialised +=
            separator +
            [date.getHours(), date.getMinutes(), date.getSeconds()]
                .map((part) => _padStartWidthZeros(part, 2))
                .join(':');
    }

    return serialised;
}

/**
 * Helper function to get the date parts of a date, with the month and smaller parts two-digit. Used in set filter and group hierarchy.
 * @param d The date to get the parts from
 * @param includeTime Whether to include the time in the returned array
 * @returns The date parts as an array of strings or null if the date is null or undefined
 * @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time.
 */
export function _getDateParts(d: Date | null | undefined, includeTime: boolean = true): null | string[] {
    if (!d) {
        return null;
    }

    const dateParts = [
        String(d.getFullYear()),
        _padStartWidthZeros(d.getMonth() + 1, 2),
        _padStartWidthZeros(d.getDate(), 2),
    ];

    if (includeTime) {
        dateParts.push(
            _padStartWidthZeros(d.getHours(), 2),
            `:${_padStartWidthZeros(d.getMinutes(), 2)}`,
            `:${_padStartWidthZeros(d.getSeconds(), 2)}`
        );
    }

    return dateParts;
}

const calculateOrdinal = (value: number) => {
    if (value > 3 && value < 21) {
        return 'th';
    }
    const remainder = value % 10;
    switch (remainder) {
        case 1:
            return 'st';
        case 2:
            return 'nd';
        case 3:
            return 'rd';
    }
    return 'th';
};

/** @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export const MONTHS = [
    'January',
    'February',
    'March',
    'April',
    'May',
    'June',
    'July',
    'August',
    'September',
    'October',
    'November',
    'December',
];

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/**
 * Serialises a Date to a string of format the defined format, does not include time.
 * @param date The date to serialise
 * @param format The string to format the date to, defaults to YYYY-MM-DD
 * @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time.
 */
export function _dateToFormattedString(date: Date, format?: string): string {
    if (format == null) {
        // returns YYYY-MM-DD, but is more efficient
        return _serialiseDate(date, false)!;
    }
    const fullYear = _padStartWidthZeros(date.getFullYear(), 4);

    const replace: { [key: string]: () => string } = {
        YYYY: () => fullYear.slice(fullYear.length - 4, fullYear.length),
        YY: () => fullYear.slice(fullYear.length - 2, fullYear.length),
        Y: () => `${date.getFullYear()}`,
        MMMM: () => MONTHS[date.getMonth()],
        MMM: () => MONTHS[date.getMonth()].slice(0, 3),
        MM: () => _padStartWidthZeros(date.getMonth() + 1, 2),
        Mo: () => `${date.getMonth() + 1}${calculateOrdinal(date.getMonth() + 1)}`,
        M: () => `${date.getMonth() + 1}`,
        Do: () => `${date.getDate()}${calculateOrdinal(date.getDate())}`,
        DD: () => _padStartWidthZeros(date.getDate(), 2),
        D: () => `${date.getDate()}`,
        dddd: () => DAYS[date.getDay()],
        ddd: () => DAYS[date.getDay()].slice(0, 3),
        dd: () => DAYS[date.getDay()].slice(0, 2),
        do: () => `${date.getDay()}${calculateOrdinal(date.getDay())}`,
        d: () => `${date.getDay()}`,
    };
    const regexp = new RegExp(Object.keys(replace).join('|'), 'g');
    return format.replace(regexp, (match) => {
        if (match in replace) {
            return replace[match]();
        }
        return match;
    });
}

/**
 * Helper function to check if a date is valid. Use isValidDateTime() to check if a date is valid and has time parts.
 * @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time.
 */
export function _isValidDate(value?: string | null, bailIfInvalidTime = false): boolean {
    return !!_parseDateTimeFromString(value, bailIfInvalidTime);
}

// check if dateTime is a valid date and has time parts
/** @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export function _isValidDateTime(value?: string | null): boolean {
    return _isValidDate(value, true);
}

/**
 * Parses a date and time from a string. Expected format is ISO-compatible `yyyy-MM-dd` or `yyyy-MM-ddTHH:mm:ssZ`.
 *
 * Because of javascript historical reasons, we need to parse the datetime manually:
 * Per MDN:
 *   When the time zone offset is absent, **date-only** forms are interpreted as a UTC time and **date-time** forms are interpreted as a local time.
 *   The interpretation as a UTC time is due to a historical spec error that was not consistent with ISO 8601 but could not be changed due to web compatibility.
 * @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time.
 */
export function _parseDateTimeFromString(
    value?: string | null,
    bailIfInvalidTime = false,
    skipValidation?: boolean
): Date | null {
    if (!value) {
        return null;
    }

    if (!skipValidation && !DATE_TIME_REGEXP.test(value)) {
        return null;
    }

    const [dateStr, timeStr] = value.split(DATE_TIME_SEPARATOR_REGEXP);

    if (!dateStr) {
        return null;
    }

    const fields = dateStr.split('-').map((f) => Number.parseInt(f, 10));

    if (fields.filter((f) => !Number.isNaN(f)).length !== 3) {
        return null;
    }

    const [year, month, day] = fields;
    const date = new Date(year, month - 1, day);

    if (year >= 0 && year < 100) {
        // new Date(0..99, ...) maps the year into the 1900s; re-set the whole date so early-AD leap days (e.g. year 0) survive
        date.setFullYear(year, month - 1, day);
    }

    if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) {
        // date was not parsed as expected so must have been invalid
        return null;
    }

    if (!timeStr && bailIfInvalidTime) {
        return null;
    }

    if (!timeStr || timeStr === '00:00:00') {
        return date;
    }

    const [hours, minutes, seconds] = timeStr.split(':').map((part) => Number.parseInt(part, 10)); // if last part includes Z, it is dropped here

    if (hours >= 0 && hours < 24) {
        date.setHours(hours);
    } else if (bailIfInvalidTime) {
        return null;
    }

    if (minutes >= 0 && minutes < 60) {
        date.setMinutes(minutes);
    } else if (bailIfInvalidTime) {
        return null;
    }

    if (seconds >= 0 && seconds < 60) {
        date.setSeconds(seconds);
    } else if (bailIfInvalidTime) {
        return null;
    }

    return date;
}

const MS_PER_DAY = 86_400_000;
/** Wider than any difference between two local UTC offsets, so local times further apart are in instant order. */
const MAX_LOCAL_OFFSET_SPAN = 2 * MS_PER_DAY;
/** Days from 0000-01-01 to 1970-01-01 in the proleptic Gregorian calendar. */
const EPOCH_DAY = 719_528;
const DAYS_IN_MONTH = [0, 31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
const DAYS_BEFORE_MONTH = [0, 0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334];
const CHAR_0 = 48;
const CHAR_HYPHEN = 45;
const CHAR_PLUS = 43;
const CHAR_COLON = 58;
const CHAR_DOT = 46;
const CHAR_SPACE = 32;
const CHAR_T = 84;
const CHAR_Z = 90;

/** The fields of the value last read by `readDateTime`, reused so that parsing allocates nothing. */
const lastRead = { year: 0, month: 0, day: 0, hours: 0, minutes: 0, seconds: 0, ms: 0, local: false };

function digitAt(value: string, index: number): number {
    const digit = value.charCodeAt(index) - CHAR_0;
    return digit >= 0 && digit <= 9 ? digit : -1;
}

function readNumber(value: string, start: number, length: number): number {
    let result = 0;
    for (let i = start, end = start + length; i < end; ++i) {
        const digit = digitAt(value, i);
        if (digit < 0) {
            return -1;
        }
        result = result * 10 + digit;
    }
    return result;
}

function isLeapYear(year: number): boolean {
    return year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
}

/**
 * Reads a value `_parseDateTimeFromString` accepts into `lastRead`, with the same validation and the same
 * out-of-range time parts ignored. Returns its time as if UTC, adjusted by its offset when it has one, else `NaN`.
 */
function readDateTime(value: string): number {
    lastRead.local = false;
    const length = value.length;
    if (length < 10 || value.charCodeAt(4) !== CHAR_HYPHEN || value.charCodeAt(7) !== CHAR_HYPHEN) {
        return Number.NaN;
    }
    const year = readNumber(value, 0, 4);
    const month = readNumber(value, 5, 2);
    const day = readNumber(value, 8, 2);
    if (year < 0 || month < 1 || month > 12 || day < 1) {
        return Number.NaN;
    }
    const leapYear = isLeapYear(year);
    if (day > DAYS_IN_MONTH[month] + (month === 2 && leapYear ? 1 : 0)) {
        return Number.NaN;
    }

    let hours = 0;
    let minutes = 0;
    let seconds = 0;
    let ms = 0;
    let offsetMinutes = 0;
    let local = true;
    if (length > 10) {
        const separator = value.charCodeAt(10);
        if ((separator !== CHAR_T && separator !== CHAR_SPACE) || value.charCodeAt(13) !== CHAR_COLON) {
            return Number.NaN;
        }
        hours = readNumber(value, 11, 2);
        minutes = readNumber(value, 14, 2);
        if (hours < 0 || minutes < 0) {
            return Number.NaN;
        }
        let i = 16;
        if (value.charCodeAt(i) === CHAR_COLON) {
            seconds = readNumber(value, i + 1, 2);
            if (seconds < 0) {
                return Number.NaN;
            }
            i += 3;
        }
        if (value.charCodeAt(i) === CHAR_DOT) {
            let digits = 0;
            for (let digit = digitAt(value, ++i); digit >= 0; digit = digitAt(value, ++i)) {
                if (digits++ < 3) {
                    ms = ms * 10 + digit;
                }
            }
            if (digits === 0) {
                return Number.NaN;
            }
            for (; digits < 3; digits++) {
                ms *= 10;
            }
        }
        if (i < length) {
            const designator = value.charCodeAt(i);
            if (designator === CHAR_Z) {
                i++;
            } else if (designator === CHAR_PLUS || designator === CHAR_HYPHEN) {
                const offsetHours = readNumber(value, i + 1, 2);
                i += 3;
                let offsetMins = 0;
                if (i < length) {
                    if (value.charCodeAt(i) === CHAR_COLON) {
                        i++;
                    }
                    offsetMins = readNumber(value, i, 2);
                    i += 2;
                }
                if (offsetHours < 0 || offsetMins < 0) {
                    return Number.NaN;
                }
                offsetMinutes = (designator === CHAR_PLUS ? 1 : -1) * (offsetHours * 60 + offsetMins);
            }
            if (i !== length) {
                return Number.NaN;
            }
            local = false;
        }
        if (hours >= 24) {
            hours = 0;
        }
        if (minutes >= 60) {
            minutes = 0;
        }
        if (seconds >= 60) {
            seconds = 0;
        }
    }

    lastRead.year = year;
    lastRead.month = month;
    lastRead.day = day;
    lastRead.hours = hours;
    lastRead.minutes = minutes;
    lastRead.seconds = seconds;
    lastRead.ms = ms;
    lastRead.local = local;

    const priorYear = year - 1;
    const leapDaysBefore = Math.floor(priorYear / 4) - Math.floor(priorYear / 100) + Math.floor(priorYear / 400) + 1;
    const epochDay =
        year * 365 + leapDaysBefore + DAYS_BEFORE_MONTH[month] + (month > 2 && leapYear ? 1 : 0) + day - 1 - EPOCH_DAY;
    return epochDay * MS_PER_DAY + ((hours * 60 + minutes - offsetMinutes) * 60 + seconds) * 1000 + ms;
}

/** The instant of the local time in `lastRead`. */
function lastReadLocalInstant(): number {
    const { year, month, day, hours, minutes, seconds, ms } = lastRead;
    const date = new Date(year, month - 1, day, hours, minutes, seconds, ms);
    if (year < 100) {
        // new Date(0..99, ...) maps the year into the 1900s
        date.setFullYear(year, month - 1, day);
    }
    return date.getTime();
}

/**
 * The instant, in epoch milliseconds, of a date string `_parseDateTimeFromString` accepts, or `NaN` when it is not
 * a valid date. A `Z` or UTC offset is honoured and milliseconds are kept; a value without either is local time.
 * @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time.
 */
export function _parseDateTimeInstant(value?: string | null): number {
    if (typeof value !== 'string') {
        return Number.NaN;
    }
    const time = readDateTime(value);
    return lastRead.local ? lastReadLocalInstant() : time;
}

/**
 * Compares two date strings by the instant each represents, as `_parseDateTimeInstant` reads it. Invalid values are
 * equal to each other and sort after valid ones.
 * @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time.
 */
// PERFORMANCE CRITICAL — called per comparison when sorting date string columns.
export function _compareDateTimeInstants(valueA: string, valueB: string): number {
    if (valueA === valueB) {
        return 0;
    }
    let timeA = readDateTime(valueA);
    const localA = lastRead.local;
    let timeB = readDateTime(valueB);
    const localB = lastRead.local;
    // only local times near each other need their instants: further apart, or both dates alone, their order is their
    // local time order
    const bothDates = valueA.length === 10 && valueB.length === 10;
    if ((localA || localB) && !bothDates && Math.abs(timeA - timeB) <= MAX_LOCAL_OFFSET_SPAN) {
        // `lastRead` still holds B
        if (localB) {
            timeB = lastReadLocalInstant();
        }
        if (localA) {
            readDateTime(valueA);
            timeA = lastReadLocalInstant();
        }
    }
    return _defaultComparator(timeA, timeB);
}
