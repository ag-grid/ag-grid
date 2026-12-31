import type { XmlTreeElement } from '../assets/xmlFactory';
import type { OoxmlRelationship } from './relationship';
import relationshipFactory from './relationship';

const relationshipsFactory = {
    getTemplate(relationships: OoxmlRelationship[]): XmlTreeElement {
        const children = relationships.map((relationship) => relationshipFactory.getTemplate(relationship));

        return {
            name: 'Relationships',
            properties: {
                rawMap: {
                    xmlns: 'http://schemas.openxmlformats.org/package/2006/relationships',
                },
            },
            children,
        };
    },
};

export default relationshipsFactory;
