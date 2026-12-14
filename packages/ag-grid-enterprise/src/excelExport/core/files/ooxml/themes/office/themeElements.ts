import type { XmlTreeElement } from '../../../../assets/xmlFactory';
import colorScheme from './colorScheme';
import fontScheme from './fontScheme';
import formatScheme from './formatScheme';

const themeElements = {
    getTemplate(): XmlTreeElement {
        return {
            name: 'a:themeElements',
            children: [colorScheme.getTemplate(), fontScheme.getTemplate(), formatScheme.getTemplate()],
        };
    },
};

export default themeElements;
