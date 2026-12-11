import type { ExcelContentType, XmlElement } from 'ag-grid-community';

const contentTypeFactory = {
    getTemplate(config: ExcelContentType): XmlElement {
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
