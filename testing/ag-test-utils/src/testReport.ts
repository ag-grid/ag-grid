/** Prints a report a person reads rather than a test asserts, such as a whole matrix, when `AG_TEST_REPORT` is set. */
export function printTestReport(title: string, lines: readonly string[]): void {
    if (process.env.AG_TEST_REPORT) {
        console.log(`\n${title}\n${lines.join('\n')}`);
    }
}
