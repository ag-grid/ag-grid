import { execFileSync } from 'child_process';

import { TERMINAL_COLORS as tc } from './terminal-colors';

// Commands run without a shell, so values read from `.gitrepo` or git output are passed as single
// arguments and never interpreted as shell syntax.
type ExecParams = [file: string, args: string[], label?: string];

function logCommand(file: string, args: string[], label?: string) {
    let msg = '> ';
    if (label) {
        msg += `${tc.grey}# ${label}${tc.reset}`;
        msg += '\n  ';
    }
    msg += `${tc.green}${[file, ...args].join(' ')}${tc.reset}`;

    console.log(msg);
}

export const createGetExecValue =
    ({ isVerbose }: { isVerbose?: boolean }) =>
    (...[file, args, label]: ExecParams) => {
        if (isVerbose) {
            logCommand(file, args, label);
        }

        const value = execFileSync(file, args).toString().trim();

        if (isVerbose) {
            const msg = `= ${tc.cyan}${value}${tc.reset}`;
            console.log(msg);
        }

        return value;
    };

export const createExec =
    ({ isVerbose }: { isVerbose?: boolean }) =>
    (...[file, args, label]: ExecParams) => {
        if (isVerbose) {
            logCommand(file, args, label);
        }
        const output = execFileSync(file, args);

        if (isVerbose) {
            console.log(output.toString());
        }
    };
