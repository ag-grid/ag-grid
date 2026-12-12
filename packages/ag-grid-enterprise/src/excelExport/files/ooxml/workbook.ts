import type { XmlTreeElement } from '../../assets/xmlFactory';
import sheetsFactory from './sheets';

const workbookFactory = {
    getTemplate(names: string[], activeTab: number): XmlTreeElement {
        return {
            name: 'workbook',
            properties: {
                prefixedAttributes: [
                    {
                        prefix: 'xmlns:',
                        map: {
                            r: 'http://schemas.openxmlformats.org/officeDocument/2006/relationships',
                        },
                    },
                ],
                rawMap: {
                    xmlns: 'http://schemas.openxmlformats.org/spreadsheetml/2006/main',
                },
            },
            children: [
                {
                    name: 'bookViews',
                    children: [
                        {
                            name: 'workbookView',
                            properties: {
                                rawMap: {
                                    activeTab,
                                },
                            },
                        },
                    ],
                },
                sheetsFactory.getTemplate(names),
            ],
        };
    },
};

export default workbookFactory;
