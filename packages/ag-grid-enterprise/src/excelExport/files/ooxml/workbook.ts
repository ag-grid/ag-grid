import { RELATIONSHIP_NAMESPACE, SPREADSHEET_NAMESPACE } from '../../assets/excelConstants';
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
                            r: RELATIONSHIP_NAMESPACE,
                        },
                    },
                ],
                rawMap: {
                    xmlns: SPREADSHEET_NAMESPACE,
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
