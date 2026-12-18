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

/** `HH:MM[:SS][.fff]` followed by `Z` or a `±hh[[:]mm]` offset. */
const TIME_WITH_TIMEZONE_REGEXP = /^(\d{2}):(\d{2})(?::(\d{2}))?(?:\.\d+)?(?:(Z)|([+-])(\d{2})(?::?(\d{2}))?)$/;

/** Builds the instant for a date and a time that has a timezone; returns null when the time or offset is out of range. */
function parseZonedTime(year: number, month: number, day: number, zoned: RegExpExecArray): Date | null {
    const [, hoursStr, minutesStr, secondsStr, utc, sign, offsetHoursStr, offsetMinutesStr] = zoned;
    const hours = Number(hoursStr);
    const minutes = Number(minutesStr);
    const seconds = secondsStr ? Number(secondsStr) : 0;
    const offsetHours = utc ? 0 : Number(offsetHoursStr);
    const offsetMinutes = utc || !offsetMinutesStr ? 0 : Number(offsetMinutesStr);

    if (hours > 23 || minutes > 59 || seconds > 59 || offsetHours > 23 || offsetMinutes > 59) {
        return null;
    }

    // setUTCFullYear rather than Date.UTC, which maps years 0..99 into the 1900s
    const date = new Date(0);
    date.setUTCFullYear(year, month - 1, day);
    date.setUTCHours(hours, minutes, seconds, 0);
    const offsetMs = (offsetHours * 60 + offsetMinutes) * 60_000;
    return new Date(date.getTime() + (sign === '-' ? offsetMs : -offsetMs));
}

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
 * Helper function to get the date parts of a date. Used in set filter.
 * @param d The date to get the parts from
 * @param includeTime Whether to include the time in the returned array
 * @returns The date parts as an array of strings or null if the date is null or undefined
 * @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time.
 */
export function _getDateParts(d: Date | null | undefined, includeTime: boolean = true): null | string[] {
    if (!d) {
        return null;
    }

    if (includeTime) {
        return [
            String(d.getFullYear()),
            String(d.getMonth() + 1),
            _padStartWidthZeros(d.getDate(), 2),
            _padStartWidthZeros(d.getHours(), 2),
            `:${_padStartWidthZeros(d.getMinutes(), 2)}`,
            `:${_padStartWidthZeros(d.getSeconds(), 2)}`,
        ];
    }

    return [d.getFullYear(), d.getMonth() + 1, _padStartWidthZeros(d.getDate(), 2)].map(String);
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
    return !!_parseDateTimeFromString(value, { bailIfInvalidTime });
}

// check if dateTime is a valid date and has time parts
/** @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export function _isValidDateTime(value?: string | null): boolean {
    return _isValidDate(value, true);
}

interface ParseDateTimeOptions {
    /** Return `null` when the time is missing or out of range, instead of ignoring it. */
    bailIfInvalidTime?: boolean;
    /** Skip the format check of the whole string. */
    skipValidation?: boolean;
    /** Read a trailing `Z` or offset as that timezone, instead of ignoring it. */
    timezoneAware?: boolean;
}

/**
 * Parses a date and time from a string. Expected format is ISO-compatible `yyyy-MM-dd` or `yyyy-MM-ddTHH:mm:ssZ`.
 *
 * Because of javascript historical reasons, we need to parse the datetime manually:
 * Per MDN:
 *   When the time zone offset is absent, **date-only** forms are interpreted as a UTC time and **date-time** forms are interpreted as a local time.
 *   The interpretation as a UTC time is due to a historical spec error that was not consistent with ISO 8601 but could not be changed due to web compatibility.
 *
 * Without `timezoneAware`, a trailing `Z` or offset is ignored and the time is read as local time.
 * With `timezoneAware`, a time ending in `Z` is read as UTC and one ending in `±hh:mm`, `±hhmm` or `±hh` is read
 * at that offset; the result is the same instant. Such a time must be in range, and milliseconds are ignored.
 * Values without a timezone, including date-only values, are read as local time either way.
 * @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time.
 */
export function _parseDateTimeFromString(
    value?: string | null,
    { bailIfInvalidTime = false, skipValidation, timezoneAware }: ParseDateTimeOptions = {}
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

    if (timezoneAware && timeStr) {
        const zoned = TIME_WITH_TIMEZONE_REGEXP.exec(timeStr);
        if (zoned) {
            return parseZonedTime(year, month, day, zoned);
        }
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
