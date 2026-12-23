/** Copies the Grid's local date and time into the UTC fields used by the timezone-free Excel writer. */
export function toExcelDate(value: Date): Date {
    return new Date(value.getTime() - value.getTimezoneOffset() * 60000);
}
