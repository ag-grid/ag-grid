import {
    builtInEntries,
    customFilterEntries,
    describeLegacyFilterModeMatrix,
    multiEntries,
} from './legacyFilterModeMatrix';

describeLegacyFilterModeMatrix('legacy filter mode matrix: custom, built-in and multi filters', [
    ...customFilterEntries,
    ...builtInEntries,
    ...multiEntries,
]);
