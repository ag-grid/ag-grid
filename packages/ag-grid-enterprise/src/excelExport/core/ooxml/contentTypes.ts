import type { XmlTreeElement } from '../assets/xmlFactory';
import type { ImageResource } from '../drawingTypes';
import type { SerializedWorksheet } from '../workbookTypes';
import type { OoxmlContentType } from './contentType';
import contentTypeFactory from './contentType';

type ImageExtension = 'jpeg' | 'png' | 'gif';
export const _normaliseImageExtension = (ext: 'jpg' | 'png' | 'gif'): ImageExtension => (ext === 'jpg' ? 'jpeg' : ext);

const contentTypesFactory = {
    getTemplate({
        sheets,
        media,
        hasCustomProperties,
    }: {
        sheets: SerializedWorksheet[];
        media: ReadonlySet<ImageResource>;
        hasCustomProperties?: boolean;
    }): XmlTreeElement {
        const worksheets = sheets.map<OoxmlContentType>((_v, i) => ({
            name: 'Override',
            ContentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml',
            PartName: `/xl/worksheets/sheet${i + 1}.xml`,
        }));

        const sheetsWithImages = sheets.filter((sheet) => sheet.resources.references.has('drawing')).length;
        const headerFooterImages = sheets.some((sheet) => sheet.resources.references.has('legacyDrawingHF'));
        const sheetsWithComments = sheets.filter((sheet) => sheet.resources.references.has('legacyDrawing')).length;
        const imageTypesObject: { [key in ImageExtension]?: boolean } = {};

        for (const image of media) {
            imageTypesObject[_normaliseImageExtension(image.type)] = true;
        }

        const imageDocs = new Array(sheetsWithImages).fill(undefined).map<OoxmlContentType>((_v, i) => ({
            name: 'Override',
            ContentType: 'application/vnd.openxmlformats-officedocument.drawing+xml',
            PartName: `/xl/drawings/drawing${i + 1}.xml`,
        }));

        const tableDocs: OoxmlContentType[] = [];
        const commentDocs = new Array(sheetsWithComments).fill(undefined).map<OoxmlContentType>((_v, i) => ({
            name: 'Override',
            ContentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.comments+xml',
            PartName: `/xl/comments${i + 1}.xml`,
        }));

        let pivotCount = 0;
        for (const sheet of sheets) {
            if (sheet.resources.pivot) {
                pivotCount++;
                for (const type of ['pivotTable', 'pivotCacheDefinition', 'pivotCacheRecords']) {
                    const folder = type === 'pivotTable' ? 'pivotTables' : 'pivotCache';
                    tableDocs.push({
                        name: 'Override',
                        ContentType: `application/vnd.openxmlformats-officedocument.spreadsheetml.${type}+xml`,
                        PartName: `/xl/${folder}/${type}${pivotCount}.xml`,
                    });
                }
            }
            const { references, table } = sheet.resources;
            if (!references.has('tablePart') || !table) {
                continue;
            }
            tableDocs.push({
                name: 'Override',
                ContentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.table+xml',
                PartName: `/xl/tables/${table.name}.xml`,
            });
        }

        const customPropertiesDocs: OoxmlContentType[] = hasCustomProperties
            ? [
                  {
                      name: 'Override',
                      ContentType: 'application/vnd.openxmlformats-officedocument.custom-properties+xml',
                      PartName: '/docProps/custom.xml',
                  },
              ]
            : [];

        const imageTypes = Object.keys(imageTypesObject).map<OoxmlContentType>((ext) => ({
            name: 'Default',
            ContentType: `image/${ext}`,
            Extension: ext,
        }));

        if (headerFooterImages || sheetsWithComments) {
            imageTypes.push({
                name: 'Default',
                Extension: 'vml',
                ContentType: 'application/vnd.openxmlformats-officedocument.vmlDrawing',
            });
        }

        const contentTypes: OoxmlContentType[] = [
            ...imageTypes,
            {
                name: 'Default',
                Extension: 'rels',
                ContentType: 'application/vnd.openxmlformats-package.relationships+xml',
            },
            {
                name: 'Default',
                ContentType: 'application/xml',
                Extension: 'xml',
            },
            {
                name: 'Override',
                ContentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml',
                PartName: '/xl/workbook.xml',
            },
            ...worksheets,
            {
                name: 'Override',
                ContentType: 'application/vnd.openxmlformats-officedocument.theme+xml',
                PartName: '/xl/theme/theme1.xml',
            },
            {
                name: 'Override',
                ContentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml',
                PartName: '/xl/styles.xml',
            },
            {
                name: 'Override',
                ContentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml',
                PartName: '/xl/sharedStrings.xml',
            },
            ...imageDocs,
            ...commentDocs,
            ...tableDocs,
            {
                name: 'Override',
                ContentType: 'application/vnd.openxmlformats-package.core-properties+xml',
                PartName: '/docProps/core.xml',
            },
            ...customPropertiesDocs,
        ];
        const children = contentTypes.map((contentType) => contentTypeFactory.getTemplate(contentType));

        return {
            name: 'Types',
            properties: {
                rawMap: {
                    xmlns: 'http://schemas.openxmlformats.org/package/2006/content-types',
                },
            },
            children,
        };
    },
};

export default contentTypesFactory;
