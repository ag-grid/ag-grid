import type { XmlElement } from 'ag-grid-community';

import colorScheme from './colorScheme';
import fontScheme from './fontScheme';
import formatScheme from './formatScheme';

const themeElements = {
    getTemplate(): XmlElement {
        return {
            name: 'a:themeElements',
            children: [colorScheme.getTemplate(), fontScheme.getTemplate(), formatScheme.getTemplate()],
        };
    },
};

export default themeElements;
