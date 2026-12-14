import type { XmlTreeElement } from '../../../assets/xmlFactory';
import type { OoxmlFont } from './styleTypes';

const fontFactory = {
    getTemplate(font: OoxmlFont): XmlTreeElement {
        const {
            size,
            color,
            fontName = 'Calibri',
            family,
            scheme,
            italic,
            bold,
            strikeThrough,
            outline,
            shadow,
            underline,
            verticalAlign,
        } = font;

        const children: XmlTreeElement[] = [];

        if (bold) {
            children.push({ name: 'b' });
        }
        if (italic) {
            children.push({ name: 'i' });
        }
        if (strikeThrough) {
            children.push({ name: 'strike' });
        }
        if (outline) {
            children.push({ name: 'outline' });
        }
        if (shadow) {
            children.push({ name: 'shadow' });
        }
        if (underline) {
            children.push({ name: 'u', properties: { rawMap: { val: underline } } });
        }
        if (verticalAlign) {
            children.push({ name: 'vertAlign', properties: { rawMap: { val: verticalAlign } } });
        }

        children.push(
            { name: 'sz', properties: { rawMap: { val: size } } },
            { name: 'color', properties: { rawMap: color } },
            { name: 'name', properties: { rawMap: { val: fontName } } }
        );
        if (family) {
            children.push({ name: 'family', properties: { rawMap: { val: family } } });
        }
        if (scheme) {
            children.push({ name: 'scheme', properties: { rawMap: { val: scheme } } });
        }

        return { name: 'font', children };
    },
};

export default fontFactory;
