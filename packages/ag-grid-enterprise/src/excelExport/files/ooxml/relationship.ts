import type { XmlTreeElement } from '../../assets/xmlFactory';

export interface OoxmlRelationship {
    Id: `rId${number}`;
    Type: string;
    Target: string;
}

const relationshipFactory = {
    getTemplate(config: OoxmlRelationship): XmlTreeElement {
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
