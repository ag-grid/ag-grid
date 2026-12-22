import { RELATIONSHIP_NAMESPACE, SPREADSHEET_NAMESPACE } from '../assets/excelConstants';
import type { XmlTreeElement } from '../assets/xmlFactory';
import sheetsFactory from './sheets';

const workbookFactory = {
    getTemplate(names: string[], activeTab: number, cacheIds: string[] = []): XmlTreeElement {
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
                ...(cacheIds.length
                    ? [
                          {
                              name: 'pivotCaches',
                              children: cacheIds.map((id, cacheId) => ({
                                  name: 'pivotCache',
                                  properties: { rawMap: { cacheId, 'r:id': id } },
                              })),
                          },
                      ]
                    : []),
            ],
        };
    },
};

export default workbookFactory;
