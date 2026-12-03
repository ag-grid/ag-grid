import { describeLegacyFilterModeMatrix, instanceEntries, miscEntries, uiEntries } from './legacyFilterModeMatrix';

describeLegacyFilterModeMatrix('legacy filter mode matrix: instances, UI and the rest', [
    ...instanceEntries,
    ...uiEntries,
    ...miscEntries,
]);
