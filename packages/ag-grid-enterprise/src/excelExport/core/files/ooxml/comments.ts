import { _escapeString } from 'ag-stack/core';

import { SPREADSHEET_NAMESPACE } from '../../assets/excelConstants';
import { replaceInvisibleCharacters } from '../../assets/excelUtils';
import type { XmlTreeElement } from '../../assets/xmlFactory';
import type { WorksheetComment } from '../../workbookTypes';
import { ARGB_BLACK } from './styles/styleMapping';

const defaultRunProperties: XmlTreeElement = {
    name: 'rPr',
    children: [
        { name: 'sz', properties: { rawMap: { val: '10' } } },
        { name: 'color', properties: { rawMap: { rgb: ARGB_BLACK } } },
        { name: 'rFont', properties: { rawMap: { val: 'Tahoma' } } },
        { name: 'family', properties: { rawMap: { val: '2' } } },
    ],
};

const boldRunProperties: XmlTreeElement = {
    name: 'rPr',
    children: [{ name: 'b' }, ...defaultRunProperties.children!],
};

const buildTextElement = (value: string, preserveSpace: boolean): XmlTreeElement => ({
    name: 't',
    properties: preserveSpace ? { rawMap: { 'xml:space': 'preserve' } } : undefined,
    textNode: _escapeString(replaceInvisibleCharacters(value) ?? ''),
});

const buildRichTextRun = (value: string, bold: boolean, preserveSpace: boolean): XmlTreeElement => ({
    name: 'r',
    children: [bold ? boldRunProperties : defaultRunProperties, buildTextElement(value, preserveSpace)],
});

const buildNoteTextChildren = (text: string, author: string | undefined, prependAuthor: boolean): XmlTreeElement[] => {
    if (!author || !prependAuthor) {
        return [buildRichTextRun(text, false, text.includes('\n') || text.trim().length !== text.length)];
    }

    return [
        buildRichTextRun(`${author}:\n`, true, true),
        buildRichTextRun(text, false, text.includes('\n') || text.trim().length !== text.length),
    ];
};

const commentsFactory = {
    getTemplate(params: {
        comments: WorksheetComment[];
        defaultAuthor: string;
        prependAuthor: boolean;
    }): XmlTreeElement {
        const authorIds = new Map<string, number>();
        const authors: string[] = [];
        const comments = params.comments.map<XmlTreeElement>((comment) => {
            const author = comment.author || params.defaultAuthor;
            let authorId = authorIds.get(author);

            if (authorId == null) {
                authorId = authors.length;
                authors.push(author);
                authorIds.set(author, authorId);
            }

            return {
                name: 'comment',
                properties: {
                    rawMap: {
                        ref: comment.ref,
                        authorId,
                    },
                },
                children: [
                    {
                        name: 'text',
                        children: buildNoteTextChildren(comment.text, author, params.prependAuthor),
                    },
                ],
            };
        });

        return {
            name: 'comments',
            properties: {
                rawMap: {
                    xmlns: SPREADSHEET_NAMESPACE,
                },
            },
            children: [
                {
                    name: 'authors',
                    children: authors.map((author) => ({
                        name: 'author',
                        textNode: _escapeString(author),
                    })),
                },
                {
                    name: 'commentList',
                    children: comments,
                },
            ],
        };
    },
};

export default commentsFactory;
