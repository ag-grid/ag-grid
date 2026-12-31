import { ZipEncodingError } from '../workbookError';
import { deflateLocalFile } from './compress';
import { convertDate, convertDecToHex, convertTime } from './convert';
import { getCrcFromCrc32Table } from './crcTable';
import type { ZipFile } from './zipContainer';

interface ZipFileHeader {
    localFileHeader: Uint8Array<ArrayBuffer>;
    centralDirectoryHeader: Uint8Array<ArrayBuffer>;
}

export interface ProcessedZipFile extends ZipFileHeader {
    content: Uint8Array<ArrayBuffer>;
    isCompressed: boolean;
}

export interface PreprocessedZipFile {
    rawContent: Uint8Array<ArrayBuffer>;
    rawSize: number;
    deflatedContent?: Uint8Array<ArrayBuffer>;
    deflatedSize?: number;
    isCompressed: boolean;
}

/** Builds both ZIP headers for an entry at the given byte offset, using the uncompressed bytes for its checksum. */
export const getHeaders = (
    currentFile: ZipFile,
    isCompressed: boolean,
    offset: number,
    rawSize: number,
    rawContent: string | Uint8Array,
    deflatedSize: number | undefined
): ZipFileHeader => {
    const { content, path, created: creationDate } = currentFile;

    const time = convertTime(creationDate);
    const dt = convertDate(creationDate);

    const crcFlag = getCrcFromCrc32Table(rawContent);
    const zipSize = deflatedSize ?? rawSize;

    const utfPath = _utf8_encode(path);
    const isUTF8 = utfPath !== path;

    let extraFields = '';
    if (isUTF8) {
        const uExtraFieldPath = convertDecToHex(1, 1) + convertDecToHex(getCrcFromCrc32Table(utfPath), 4) + utfPath;
        extraFields = '\x75\x70' + convertDecToHex(uExtraFieldPath.length, 2) + uExtraFieldPath;
    }

    const commonHeader =
        '\x14\x00' + // version needed to extract
        (isUTF8 ? '\x00\x08' : '\x00\x00') + // language encoding flag (EFS)
        convertDecToHex(isCompressed ? 8 : 0, 2) + // compression method (ECMA-376 Part 2)
        convertDecToHex(time, 2) + // last modified time
        convertDecToHex(dt, 2) + // last modified date
        convertDecToHex(zipSize ? crcFlag : 0, 4) +
        convertDecToHex(deflatedSize ?? rawSize, 4) + // compressed size
        convertDecToHex(rawSize, 4) + // uncompressed size
        convertDecToHex(utfPath.length, 2) + // file name length
        convertDecToHex(extraFields.length, 2); // extra field length

    const localFileHeader = 'PK\x03\x04' + commonHeader + utfPath + extraFields;
    const centralDirectoryHeader =
        'PK\x01\x02' + // central header
        '\x14\x00' +
        commonHeader + // file header
        '\x00\x00' +
        '\x00\x00' +
        '\x00\x00' +
        (content ? '\x00\x00\x00\x00' : '\x10\x00\x00\x00') + // external file attributes
        convertDecToHex(offset, 4) + // relative offset of local header
        utfPath + // file name
        extraFields; // extra field

    return {
        localFileHeader: Uint8Array.from(localFileHeader, (character) => character.charCodeAt(0)),
        centralDirectoryHeader: Uint8Array.from(centralDirectoryHeader, (character) => character.charCodeAt(0)),
    };
};

/** Decodes the entry and deflates non-empty files, retaining the original bytes for the checksum. */
export const preprocessFileForZip = async (currentFile: ZipFile): Promise<PreprocessedZipFile> => {
    const { content } = currentFile;

    const { size: rawSize, content: rawContent } = !content
        ? { size: 0, content: Uint8Array.from([]) }
        : getDecodedContent(content);

    let deflatedContent: Uint8Array<ArrayBuffer> | undefined;
    let deflatedSize: number | undefined;
    let deflationPerformed = false;

    const shouldDeflate = currentFile.type === 'file' && rawContent && rawSize > 0;
    if (shouldDeflate) {
        const result = await deflateLocalFile(rawContent);
        deflatedContent = result.content;
        deflatedSize = result.size;
        deflationPerformed = true;
    }

    return {
        rawContent,
        rawSize,
        deflatedContent,
        deflatedSize,
        isCompressed: deflationPerformed,
    };
};

/** Builds an uncompressed ZIP entry at the given byte offset. */
export const getHeaderAndContent = (currentFile: ZipFile, offset: number): ProcessedZipFile => {
    const { content } = currentFile;

    const { content: rawContent } = !content ? { content: Uint8Array.from([]) } : getDecodedContent(content);

    const headers = getHeaders(currentFile, false, offset, rawContent.length, rawContent, undefined);

    return {
        ...headers,
        content: rawContent,
        isCompressed: false,
    };
};

/** Encodes the ZIP trailer from the entry count, central directory size and directory offset in bytes. */
export const buildCentralDirectoryEnd = (tLen: number, cLen: number, lLen: number): Uint8Array<ArrayBuffer> => {
    const str =
        'PK\x05\x06' + // central folder end
        '\x00\x00' +
        '\x00\x00' +
        convertDecToHex(tLen, 2) + // total number of entries in the central folder
        convertDecToHex(tLen, 2) + // total number of entries in the central folder
        convertDecToHex(cLen, 4) + // size of the central folder
        convertDecToHex(lLen, 4) + // central folder start offset
        '\x00\x00';

    return Uint8Array.from(str, (character) => character.charCodeAt(0));
};

// encode UTF-8 using the algorithm from https://github.com/mathiasbynens/utf8.js
function _utf8_encode(input: string | null): string {
    const stringFromCharCode = String.fromCharCode;

    function ucs2decode(string: string | null): number[] {
        const output: number[] = [];

        if (!string) {
            return [];
        }

        const len = string.length;

        let counter = 0;
        let value;
        let extra;

        while (counter < len) {
            value = string.charCodeAt(counter++);
            if (value >= 0xd800 && value <= 0xdbff && counter < len) {
                // high surrogate, and there is a next character
                extra = string.charCodeAt(counter++);
                if ((extra & 0xfc00) == 0xdc00) {
                    // low surrogate
                    output.push(((value & 0x3ff) << 10) + (extra & 0x3ff) + 0x10000);
                } else {
                    // unmatched surrogate; only append this code unit, in case the next
                    // code unit is the high surrogate of a surrogate pair
                    output.push(value);
                    counter--;
                }
            } else {
                output.push(value);
            }
        }
        return output;
    }

    function checkScalarValue(point: number) {
        if (point < 0xd800 || point > 0xdfff) {
            return;
        }
        throw new ZipEncodingError(point);
    }

    function createByte(point: number, shift: number) {
        return stringFromCharCode(((point >> shift) & 0x3f) | 0x80);
    }

    function encodeCodePoint(point: number): string {
        if ((point & 0xffffff80) == 0) {
            // 1-byte sequence
            return stringFromCharCode(point);
        }

        let symbol = '';

        if ((point & 0xfffff800) == 0) {
            // 2-byte sequence
            symbol = stringFromCharCode(((point >> 6) & 0x1f) | 0xc0);
        } else if ((point & 0xffff0000) == 0) {
            // 3-byte sequence
            checkScalarValue(point);
            symbol = stringFromCharCode(((point >> 12) & 0x0f) | 0xe0);
            symbol += createByte(point, 6);
        } else if ((point & 0xffe00000) == 0) {
            // 4-byte sequence
            symbol = stringFromCharCode(((point >> 18) & 0x07) | 0xf0);
            symbol += createByte(point, 12);
            symbol += createByte(point, 6);
        }
        symbol += stringFromCharCode((point & 0x3f) | 0x80);
        return symbol;
    }

    let byteString = '';

    for (const codePoint of ucs2decode(input)) {
        byteString += encodeCodePoint(codePoint);
    }

    return byteString;
}

const getDecodedContent = (
    content: string | Uint8Array<ArrayBuffer>
): {
    size: number;
    content: Uint8Array<ArrayBuffer>;
} => {
    let contentToUse: Uint8Array<ArrayBuffer>;
    // base64 content is passed as string
    if (typeof content === 'string') {
        const base64String = atob(content.split(';base64,')[1]);
        contentToUse = Uint8Array.from(base64String, (character) => character.charCodeAt(0));
    } else {
        contentToUse = content;
    }

    return {
        size: contentToUse.length,
        content: contentToUse,
    };
};
