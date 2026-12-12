import type { XmlTreeElement } from '../../../assets/xmlFactory';
import themeElements from './office/themeElements';

const officeTheme = {
    getTemplate(): XmlTreeElement {
        return {
            name: 'a:theme',
            properties: {
                prefixedAttributes: [
                    {
                        prefix: 'xmlns:',
                        map: {
                            a: 'http://schemas.openxmlformats.org/drawingml/2006/main',
                        },
                    },
                ],
                rawMap: {
                    name: 'Office Theme',
                },
            },
            children: [
                themeElements.getTemplate(),
                {
                    name: 'a:objectDefaults',
                },
                {
                    name: 'a:extraClrSchemeLst',
                },
            ],
        };
    },
};

export default officeTheme;
