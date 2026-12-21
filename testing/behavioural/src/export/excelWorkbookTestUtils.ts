import * as XLSX from 'xlsx';

export async function readExcelWorkbook(blob: Blob | string | undefined) {
    expect(blob).toBeInstanceOf(Blob);
    if (!(blob instanceof Blob)) {
        throw new Error('Expected an Excel workbook');
    }
    const data = new Uint8Array(await blob.arrayBuffer());
    const zip = XLSX.CFB.read(data, { type: 'array' });
    const readFile = (path: string) => XLSX.CFB.find(zip, path).content;
    const readXml = (path: string) => {
        const xml = new DOMParser().parseFromString(new TextDecoder().decode(readFile(path)), 'application/xml');
        expect(xml.querySelector('parsererror')).toBeNull();
        return xml;
    };
    return { data, zip, readFile, readXml };
}
