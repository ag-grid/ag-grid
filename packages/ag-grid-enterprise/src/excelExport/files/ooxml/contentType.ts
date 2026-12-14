import type { XmlTreeElement } from '../../assets/xmlFactory';

export type OoxmlContentType =
    | { name: 'Default'; ContentType: string; Extension: string; PartName?: never }
    | { name: 'Override'; ContentType: string; PartName: string; Extension?: never };

const contentTypeFactory = {
    getTemplate(config: OoxmlContentType): XmlTreeElement {
        const { name, ContentType, Extension, PartName } = config;

        return {
            name,
            properties: {
                rawMap: {
                    Extension,
                    PartName,
                    ContentType,
                },
            },
        };
    },
};

export default contentTypeFactory;
