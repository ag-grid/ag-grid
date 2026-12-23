import {
    _compareDateTimeInstants,
    _getDateParts,
    _isValidDate,
    _isValidDateTime,
    _parseDateTimeFromString,
    _parseDateTimeInstant,
    _serialiseDate,
} from './date';

describe('_serialiseDate', () => {
    it('returns null if no date is supplied', () => {
        expect(_serialiseDate(null)).toBeNull();
    });

    it('serialises dates using hyphen by default', () => {
        const date = new Date(2020, 2, 27, 14, 22, 19);
        const result = _serialiseDate(date);

        expect(result).toBe('2020-03-27T14:22:19');
    });

    it('can serialise with a different separator', () => {
        const date = new Date(2020, 2, 27, 14, 22, 19);
        const result = _serialiseDate(date, true, ' ');

        expect(result).toBe('2020-03-27 14:22:19');
    });

    it('pads parts to two digits', () => {
        const date = new Date(2020, 2, 4, 3, 7, 2);
        const result = _serialiseDate(date, true);

        expect(result).toBe('2020-03-04T03:07:02');
    });

    it('will not include time if instructed', () => {
        const date = new Date(2020, 2, 27, 14, 22, 19);
        const result = _serialiseDate(date, false);

        expect(result).toBe('2020-03-27');
    });

    it('pads a year before 100AD to four digits', () => {
        const date = new Date(2000, 0, 1);
        date.setFullYear(87);
        const result = _serialiseDate(date, false);

        expect(result).toBe('0087-01-01');
    });

    it('pads a three-digit year to four digits', () => {
        const date = new Date(2000, 0, 1);
        date.setFullYear(987);
        const result = _serialiseDate(date, false);

        expect(result).toBe('0987-01-01');
    });
});

describe('_getDateParts', () => {
    it('returns two-digit month, day and time parts', () => {
        const date = new Date(2020, 2, 8, 3, 5, 9);

        expect(_getDateParts(date)).toEqual(['2020', '03', '08', '03', ':05', ':09']);
        expect(_getDateParts(date, false)).toEqual(['2020', '03', '08']);
    });
});

describe('_parseDateTimeFromString', () => {
    it('can parse date', () => {
        const value = '2020-03-27';
        const result = _parseDateTimeFromString(value);

        expect(result).toStrictEqual(new Date(2020, 2, 27));
    });

    it.each([null, '2017', '2017-', '2017-03', '2017-03-', '2017-00-04', '2017-13-05', '2017-02-30'])(
        'returns null if invalid value supplied: %s',
        (value) => {
            expect(_parseDateTimeFromString(value)).toBeNull();
        }
    );

    it('can parse date with time', () => {
        const value = '2020-03-30T14:19:34Z';
        const result = _parseDateTimeFromString(value);

        expect(result).toStrictEqual(new Date(2020, 2, 30, 14, 19, 34));
    });

    it('ignores out-of-range but well-shaped time parts', () => {
        const result = _parseDateTimeFromString('2020-03-30T25:61:61');

        expect(result).toStrictEqual(new Date(2020, 2, 30));
    });

    it('returns null for a malformed time portion', () => {
        expect(_parseDateTimeFromString('2020-03-30T-1:-1:-1')).toBeNull();
    });

    it.each(['0087-01-01', '0000-01-01', '0987-06-15'])(
        'parses a year before 100AD without shifting into the 1900s: %s',
        (value) => {
            const result = _parseDateTimeFromString(value);
            const expectedYear = Number.parseInt(value.slice(0, 4), 10);

            expect(result).not.toBeNull();
            expect(result!.getFullYear()).toBe(expectedYear);
        }
    );

    it('parses the leap day of a leap year before 100AD (year 0 is a leap year)', () => {
        const result = _parseDateTimeFromString('0000-02-29');

        expect(result).not.toBeNull();
        expect(result!.getFullYear()).toBe(0);
        expect(result!.getMonth()).toBe(1);
        expect(result!.getDate()).toBe(29);
    });

    it('returns null for a February 29th in a non-leap year before 100AD', () => {
        expect(_parseDateTimeFromString('0001-02-29')).toBeNull();
    });

    it('round-trips a year before 100AD through serialise and parse', () => {
        const date = new Date(2000, 0, 1);
        date.setFullYear(87);

        const result = _parseDateTimeFromString(_serialiseDate(date, false));

        expect(result).not.toBeNull();
        expect(result!.getFullYear()).toBe(87);
        expect(result!.getMonth()).toBe(0);
        expect(result!.getDate()).toBe(1);
    });
});

describe('isValidDateTime', () => {
    it('returns true for valid date time', () => {
        const date = '2020-03-30T14:19:34Z';
        expect(_isValidDateTime(date)).toBe(true);
    });

    it.each(['2020-03-30T14:19:34', '2020-03-30T14:19:34+00:00', '2020-03-30T14:19:34+01:00'])(
        'returns true for valid date time with different formats: %s',
        (date) => {
            expect(_isValidDateTime(date)).toBe(true);
        }
    );
    it.each(['2020-03-30T25:61:61Z', null, undefined, '', '2020-03-30', '2020-03-30T14:19:345'])(
        'returns false for invalid date time: %s',
        (date) => {
            expect(_isValidDateTime(date)).toBe(false);
        }
    );
});

describe('isValidDate', () => {
    it('returns true for valid date', () => {
        expect(_isValidDate('2020-03-30')).toBe(true);
    });

    it.each(['invalid', '', null, undefined, '2020/03/30', '30-01-2020'])(
        'returns false for invalid date: %s',
        (date) => {
            expect(_isValidDate(date)).toBe(false);
        }
    );

    it.each(['2025-05-23T11-08-35.rtf', '2025-05-23 invoice', '2020-03-30-extra', '2020-03-30T14:19:345'])(
        'returns false for a date prefix followed by non-time content: %s',
        (date) => {
            expect(_isValidDate(date)).toBe(false);
        }
    );

    it.each([
        '2020-03-30T14:19',
        '2020-03-30T14:19:34',
        '2020-03-30T14:19:34Z',
        '2020-03-30T14:19:34.123',
        '2020-03-30T14:19:34.123Z',
        '2020-03-30T14:19:34+00:00',
        '2020-03-30T14:19:34+01:00',
        '2020-03-30T25:61:61',
    ])('returns true for a well-shaped time portion (range-permissive): %s', (date) => {
        expect(_isValidDate(date)).toBe(true);
    });
});

describe('_parseDateTimeInstant', () => {
    it.each([
        ['2020-10-11T01:00:00Z', '2020-10-11T01:00:00.000Z'],
        ['2020-10-10T23:00:00-05:00', '2020-10-11T04:00:00.000Z'],
        ['2020-10-10T22:00:00-0700', '2020-10-11T05:00:00.000Z'],
        ['2020-10-11T05:30:00+05', '2020-10-11T00:30:00.000Z'],
        ['2020-10-11T05:30:00+05:30', '2020-10-11T00:00:00.000Z'],
        ['2020-10-11 01:00Z', '2020-10-11T01:00:00.000Z'],
        ['2020-10-11T01:00:00.1Z', '2020-10-11T01:00:00.100Z'],
        ['2020-10-11T01:00:00.123456Z', '2020-10-11T01:00:00.123Z'],
        ['2000-02-29T12:00:00Z', '2000-02-29T12:00:00.000Z'],
        ['1600-02-29T00:00:00Z', '1600-02-29T00:00:00.000Z'],
        ['2020-03-30T25:61:61Z', '2020-03-30T00:00:00.000Z'],
    ])('honours the offset of %s', (value, expected) => {
        expect(new Date(_parseDateTimeInstant(value)).toISOString()).toBe(expected);
    });

    it('reads a value without an offset as local time', () => {
        expect(_parseDateTimeInstant('2020-03-27')).toBe(new Date(2020, 2, 27).getTime());
        expect(_parseDateTimeInstant('2020-03-27T14:19:34.5')).toBe(new Date(2020, 2, 27, 14, 19, 34, 500).getTime());
    });

    it('keeps a year before 100AD', () => {
        const expected = new Date(Date.UTC(2000, 1, 29));
        expected.setUTCFullYear(0, 1, 29);

        expect(_parseDateTimeInstant('0000-02-29T00:00:00Z')).toBe(expected.getTime());
        expect(new Date(_parseDateTimeInstant('0087-01-01')).getFullYear()).toBe(87);
    });

    it.each([
        null,
        undefined,
        '',
        'not a date',
        '2021-02-29T10:00:00Z',
        '2017-13-05',
        '2020-03-30T10',
        '2020-03-30T10:00:00.Z',
        '2020-03-30T10:00:00+05:3',
        '2020-03-30T10:00:00X',
    ])('returns NaN for %s', (value) => {
        expect(_parseDateTimeInstant(value)).toBeNaN();
    });

    it('agrees with Date for UTC timestamps', () => {
        for (let time = Date.UTC(1, 0, 1); time < Date.UTC(9999, 0, 1); time += 7_777_777_777_777) {
            const iso = new Date(time).toISOString();
            expect(_parseDateTimeInstant(iso)).toBe(time);
        }
    });
    it.each([
        '2020-03-27',
        '0000-02-29',
        '2020-03-27T14:19',
        '2020-03-27 14:19:34',
        '2020-03-27T25:61:61',
        '2020-03-27T14:19:34.5',
        '2020-03-27T14:19:34Z',
        '2020-03-27T14:19:34-07:00',
        '',
        '2020',
        '2017-02-30',
        '2020-03-27T',
        '2020-03-27T14',
        '2020-03-27T-1:-1:-1',
        '2020-03-27T14:19:34.',
        '2020-03-27T14:19:34+5',
        '2025-05-23T11-08-35.rtf',
    ])('accepts %s exactly when _parseDateTimeFromString does', (value) => {
        expect(Number.isNaN(_parseDateTimeInstant(value))).toBe(_parseDateTimeFromString(value) == null);
    });

    it.each(['2020-03-27', '0087-01-01', '2020-03-27T14:19', '2020-03-27 14:19:34', '2020-03-27T25:61:61'])(
        'reads %s as the same local time as _parseDateTimeFromString',
        (value) => {
            expect(_parseDateTimeInstant(value)).toBe(_parseDateTimeFromString(value)!.getTime());
        }
    );
});

describe('_compareDateTimeInstants', () => {
    it('orders values by instant', () => {
        const values = [
            '2020-10-10T22:00:00-07:00',
            '2020-10-11T01:00:00Z',
            '2020-10-10T23:00:00-05:00',
            '2020-10-10T20:00:00Z',
        ];

        expect(values.sort(_compareDateTimeInstants)).toEqual([
            '2020-10-10T20:00:00Z',
            '2020-10-11T01:00:00Z',
            '2020-10-10T23:00:00-05:00',
            '2020-10-10T22:00:00-07:00',
        ]);
    });

    it('treats the same instant written differently as equal', () => {
        expect(_compareDateTimeInstants('2020-10-11T01:00:00Z', '2020-10-11T02:00:00.000+01:00')).toBe(0);
        expect(_compareDateTimeInstants('2020-10-11T01:00:00.1234Z', '2020-10-11T01:00:00.1235Z')).toBe(0);
    });

    it('sorts invalid values after valid ones, equal to each other', () => {
        expect(_compareDateTimeInstants('', '2020-10-11')).toBe(1);
        expect(_compareDateTimeInstants('2020-10-11', 'not a date')).toBe(-1);
        expect(_compareDateTimeInstants('', 'not a date')).toBe(0);
    });

    it('orders local and offset values as their instants do', () => {
        const values: string[] = [];
        for (let day = 1; day <= 28; day += 9) {
            for (let hour = 0; hour < 24; hour += 5) {
                const date = `2021-03-${String(day).padStart(2, '0')}`;
                const time = `${String(hour).padStart(2, '0')}:30`;
                values.push(
                    date,
                    `${date}T${time}`,
                    `${date}T${time}Z`,
                    `${date}T${time}+13:00`,
                    `${date}T${time}-11:00`
                );
            }
        }

        const byInstant = (a: string, b: string) => _parseDateTimeInstant(a) - _parseDateTimeInstant(b);

        expect(values.slice().sort(_compareDateTimeInstants)).toEqual(values.slice().sort(byInstant));
    });
});
