import type { ExecutorContext } from '@nx/devkit';
import type { BatchExecutorTaskResult } from 'ag-shared/plugin-utils';

import type { ExecutorOptions, GeneratorsUsed } from './executor';
import generateFiles from './executor';
import type { GridOptionsType } from './generator/types';

export type Message = {
    taskName: string;
    options: ExecutorOptions;
    gridOptionsTypes: Record<string, GridOptionsType>;
};

export type ProcessorResult = BatchExecutorTaskResult & { generators?: GeneratorsUsed };

export default async function processor(msg: Message) {
    const { options, taskName, gridOptionsTypes } = msg;

    let result: ProcessorResult;
    try {
        const fileResults = await generateFiles(options, {} as ExecutorContext, gridOptionsTypes);
        result = {
            task: taskName,
            result: { success: fileResults.success, terminalOutput: fileResults.terminalOutput ?? '' },
            generators: fileResults.generators,
        };
    } catch (e) {
        result = { task: taskName, result: { success: false, terminalOutput: `${e}` } };
    }

    return result;
}
