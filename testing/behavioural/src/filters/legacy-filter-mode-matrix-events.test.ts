import { describeLegacyFilterModeMatrix, eventEntries, floatingEntries } from './legacyFilterModeMatrix';

describeLegacyFilterModeMatrix('legacy filter mode matrix: floating filters and events', [
    ...floatingEntries,
    ...eventEntries,
]);
