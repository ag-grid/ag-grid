/** Packs local time into the DOS time field used by ZIP entries, with two-second resolution. */
export const convertTime = (date: Date): number => {
    let time = date.getHours();
    time <<= 6;
    time = time | date.getMinutes();
    time <<= 5;
    time = time | (date.getSeconds() / 2);

    return time;
};

/** Packs the local calendar date into the ZIP date field, counting years from 1980. */
export const convertDate = (date: Date): number => {
    let dt = date.getFullYear() - 1980;
    dt <<= 4;
    dt = dt | (date.getMonth() + 1);
    dt <<= 5;
    dt = dt | date.getDate();

    return dt;
};

/** Returns a fixed-width little-endian binary string, not printable hexadecimal digits. */
export function convertDecToHex(number: number, bytes: number): string {
    let hex = '';

    for (let i = 0; i < bytes; i++) {
        hex += String.fromCharCode(number & 0xff);
        number >>>= 8;
    }

    return hex;
}
