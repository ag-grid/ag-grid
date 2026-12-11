import type { ExcelRelationship, XmlElement } from 'ag-grid-community';

const relationshipFactory = {
    getTemplate(config: ExcelRelationship): XmlElement {
        const { Id, Type, Target } = config;
        return {
            name: 'Relationship',
            properties: {
                rawMap: {
                    Id,
                    Type,
                    Target,
                },
            },
        };
    },
};

export default relationshipFactory;
