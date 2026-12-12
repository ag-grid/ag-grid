import { _escapeString } from 'ag-stack';

import type { ExcelImage } from 'ag-grid-community';

import type { XmlFactoryElement, XmlTreeElement } from '../../assets/xmlFactory';
import type { ImageAnchor, ImageAnchorBox, ImageColor } from '../../drawingTypes';
import type { WorksheetResources } from '../../workbookTypes';

const getAnchor = (name: string, imageAnchor: ImageAnchor): XmlTreeElement => ({
    name: `xdr:${name}`,
    children: [
        {
            name: 'xdr:col',
            textNode: imageAnchor.col.toString(),
        },
        {
            name: 'xdr:colOff',
            textNode: imageAnchor.offsetX.toString(),
        },
        {
            name: 'xdr:row',
            textNode: imageAnchor.row.toString(),
        },
        {
            name: 'xdr:rowOff',
            textNode: imageAnchor.offsetY.toString(),
        },
    ],
});

const getAccessibilityExtensions = (image: ExcelImage): XmlTreeElement[] | undefined => {
    const recolor = image.recolor?.toLowerCase();
    if (recolor !== 'grayscale' && recolor !== 'sepia' && recolor !== 'washout') {
        return;
    }

    return [
        {
            name: 'a:extLst',
            children: [
                {
                    name: 'a:ext',
                    properties: {
                        rawMap: {
                            uri: '{C183D7F6-B498-43B3-948B-1728B52AA6E4}',
                        },
                    },
                    children: [
                        {
                            name: 'adec:decorative',
                            properties: {
                                rawMap: {
                                    val: '0',
                                    'xmlns:adec': 'http://schemas.microsoft.com/office/drawing/2017/decorative',
                                },
                            },
                        },
                    ],
                },
            ],
        },
    ];
};

const getNvPicPr = (image: ExcelImage, index: number) => ({
    name: 'xdr:nvPicPr',
    children: [
        {
            name: 'xdr:cNvPr',
            properties: {
                rawMap: {
                    id: index,
                    name: _escapeString(image.id),
                    descr: _escapeString(image.altText),
                },
            },
            // adec:decorative has no documented default, so omission and an explicit val="0" are
            // not equivalent to accessibility consumers. Never emit a16:creationId with a shared GUID.
            children: getAccessibilityExtensions(image),
        },
        {
            name: 'xdr:cNvPicPr',
            properties: {
                rawMap: {
                    preferRelativeResize: '0',
                },
            },
            children: [
                {
                    name: 'a:picLocks',
                },
            ],
        },
    ],
});

const getColorDetails = (color: ImageColor): XmlTreeElement[] | undefined => {
    if (!color.saturation && !color.tint) {
        return;
    }
    const ret: XmlTreeElement[] = [];

    if (color.saturation) {
        ret.push({
            name: 'a:satMod',
            properties: {
                rawMap: {
                    val: color.saturation * 1000,
                },
            },
        });
    }

    if (color.tint) {
        ret.push({
            name: 'a:tint',
            properties: {
                rawMap: {
                    val: color.tint * 1000,
                },
            },
        });
    }

    return ret;
};

const getDuoTone = (primaryColor: ImageColor, secondaryColor: ImageColor): XmlTreeElement => {
    return {
        name: 'a:duotone',
        children: [
            {
                name: 'a:prstClr',
                properties: {
                    rawMap: {
                        val: primaryColor.color,
                    },
                },
                children: getColorDetails(primaryColor),
            },
            {
                name: 'a:srgbClr',
                properties: {
                    rawMap: {
                        val: secondaryColor.color,
                    },
                },
                children: getColorDetails(secondaryColor),
            },
        ],
    };
};

const getBlipFill = (image: ExcelImage, index: number) => {
    let blipChildren: XmlTreeElement[] | undefined;

    if (image.transparency) {
        const transparency = Math.max(0, Math.min(image.transparency, 100));
        blipChildren = [
            {
                name: 'a:alphaModFix',
                properties: {
                    rawMap: {
                        amt: 100000 - Math.round(transparency * 1000),
                    },
                },
            },
        ];
    }

    if (image.recolor) {
        blipChildren ??= [];
        switch (image.recolor.toLocaleLowerCase()) {
            case 'grayscale':
                blipChildren.push({ name: 'a:grayscl' });
                break;
            case 'sepia':
                blipChildren.push(getDuoTone({ color: 'black' }, { color: 'D9C3A5', tint: 50, saturation: 180 }));
                break;
            case 'washout':
                blipChildren.push({
                    name: 'a:lum',
                    properties: {
                        rawMap: {
                            bright: '70000',
                            contrast: '-70000',
                        },
                    },
                });
                break;
            default:
        }
    }

    return {
        name: 'xdr:blipFill',
        children: [
            {
                name: 'a:blip',
                properties: {
                    rawMap: {
                        cstate: 'print',
                        'r:embed': `rId${index}`,
                        'xmlns:r': 'http://schemas.openxmlformats.org/officeDocument/2006/relationships',
                    },
                },
                children: blipChildren,
            },
            {
                name: 'a:stretch',
                children: [
                    {
                        name: 'a:fillRect',
                    },
                ],
            },
        ],
    };
};

const getSpPr = (image: ExcelImage, imageBoxSize: ImageAnchorBox) => {
    const xfrm: XmlTreeElement = {
        name: 'a:xfrm',
        children: [
            {
                name: 'a:off',
                properties: {
                    rawMap: {
                        x: imageBoxSize.x,
                        y: imageBoxSize.y,
                    },
                },
            },
            {
                name: 'a:ext',
                properties: {
                    rawMap: {
                        cx: imageBoxSize.width,
                        cy: imageBoxSize.height,
                    },
                },
            },
        ],
    };

    if (image.rotation) {
        const rotation = image.rotation;
        xfrm.properties = {
            rawMap: {
                rot: Math.max(0, Math.min(rotation, 360)) * 60000,
            },
        };
    }

    const prstGeom: XmlTreeElement = {
        name: 'a:prstGeom',
        properties: {
            rawMap: {
                prst: 'rect',
            },
        },
        children: [{ name: 'a:avLst' }],
    };

    const ret = {
        name: 'xdr:spPr',
        children: [xfrm, prstGeom],
    };

    return ret;
};

const getPicture = (
    image: ExcelImage,
    currentIndex: number,
    worksheetImageIndex: number,
    imageBoxSize: ImageAnchorBox
): XmlTreeElement => {
    return {
        name: 'xdr:pic',
        children: [
            getNvPicPr(image, currentIndex + 1),
            getBlipFill(image, worksheetImageIndex + 1),
            getSpPr(image, imageBoxSize),
        ],
    };
};

function* getImageTemplates(resources: WorksheetResources): Iterable<XmlTreeElement> {
    const sheetImages = resources.images;
    const sheetImageIds = resources.imageIds;
    for (let i = 0, len = sheetImages.length; i < len; ++i) {
        const image = sheetImages[i];
        const boxSize = image.box;
        yield {
            name: 'xdr:twoCellAnchor',
            properties: {
                rawMap: {
                    editAs: getEditAs(image.positioning),
                },
            },
            children: [
                getAnchor('from', boxSize.from),
                getAnchor('to', boxSize.to),
                getPicture(image, i, sheetImageIds.get(image.id)!, boxSize),
                { name: 'xdr:clientData' },
            ],
        };
    }
}

function getEditAs(positioning: ExcelImage['positioning']): 'absolute' | 'oneCell' | 'twoCell' {
    switch (positioning) {
        case 'move':
            return 'oneCell';
        case 'moveAndResize':
            return 'twoCell';
        default:
            return 'absolute';
    }
}

const drawingFactory = {
    getTemplate(resources: WorksheetResources): XmlFactoryElement {
        return {
            name: 'xdr:wsDr',
            properties: {
                rawMap: {
                    'xmlns:a': 'http://schemas.openxmlformats.org/drawingml/2006/main',
                    'xmlns:xdr': 'http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing',
                },
            },
            children: getImageTemplates(resources),
        };
    },
};

export default drawingFactory;
