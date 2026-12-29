// CSV and Excel files are built in the browser from data the server has already permission-checked.
import { fromMillis } from '@/core/money';
import type { Report } from '@/core/reports';

function download(name: string, data: BlobPart, type: string) {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Stop a spreadsheet from running text such as "=HYPERLINK(...)" as a formula. */
const safe = (text: string) => (/^[=+\-@\t\r]/.test(text) && !/^[+-]?\d+(\.\d+)?$/.test(text) ? `'${text}` : text);

const cell = (report: Report, row: Report['rows'][number], i: number, precision: number) => {
  const col = report.columns[i];
  const value = row[col.key] ?? '';
  if (col.type === 'money') return fromMillis(Number(value), precision);
  return String(value);
};

export function downloadCsv(report: Report, name: string, precision: number) {
  const quote = (v: string) => `"${v.replace(/"/g, '""')}"`;
  const lines = [report.columns.map((c) => quote(c.label)).join(',')];
  report.rows.forEach((row) => lines.push(report.columns
    .map((c, i) => quote(c.type === 'text' ? safe(cell(report, row, i, precision)) : cell(report, row, i, precision))).join(',')));
  download(`${name}.csv`, '\ufeff' + lines.join('\r\n'), 'text/csv;charset=utf-8');
}

export async function buildXlsx(report: Report, precision: number): Promise<Uint8Array> {
  const { zipSync, strToU8 } = await import('fflate');
  const esc = (s: string) => s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const column = (i: number): string => (i >= 26 ? column(Math.floor(i / 26) - 1) : '') + String.fromCharCode(65 + (i % 26));
  const text = (ref: string, value: string, style = 0) => `<c r="${ref}" t="inlineStr" s="${style}"><is><t xml:space="preserve">${esc(value)}</t></is></c>`;
  const rows = [report.columns.map((c, i) => text(`${column(i)}1`, c.label, 1)).join('')];
  report.rows.forEach((row, r) => rows.push(report.columns.map((c, i) => {
    const ref = `${column(i)}${r + 2}`;
    // Inline strings are never evaluated as formulas, so no escaping prefix is needed here.
    if (c.type === 'text') return text(ref, cell(report, row, i, precision));
    return `<c r="${ref}" s="${c.type === 'money' ? 2 : 0}"><v>${cell(report, row, i, precision)}</v></c>`;
  }).join('')));
  const xml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  const ns = 'http://schemas.openxmlformats.org';
  const format = precision === 2 ? '#,##0.00' : '#,##0.000';
  const files: Record<string, string> = {
    '[Content_Types].xml': `${xml}<Types xmlns="${ns}/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`,
    '_rels/.rels': `${xml}<Relationships xmlns="${ns}/package/2006/relationships"><Relationship Id="rId1" Type="${ns}/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    'xl/workbook.xml': `${xml}<workbook xmlns="${ns}/spreadsheetml/2006/main" xmlns:r="${ns}/officeDocument/2006/relationships"><sheets><sheet name="Report" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': `${xml}<Relationships xmlns="${ns}/package/2006/relationships"><Relationship Id="rId1" Type="${ns}/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${ns}/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`,
    'xl/styles.xml': `${xml}<styleSheet xmlns="${ns}/spreadsheetml/2006/main"><numFmts count="1"><numFmt numFmtId="164" formatCode="${format}"/></numFmts><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="3"><xf/><xf fontId="1" applyFont="1"/><xf numFmtId="164" applyNumberFormat="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`,
    'xl/worksheets/sheet1.xml': `${xml}<worksheet xmlns="${ns}/spreadsheetml/2006/main"><cols><col min="1" max="${report.columns.length}" width="18" customWidth="1"/></cols><sheetData>${rows.map((r, i) => `<row r="${i + 1}">${r}</row>`).join('')}</sheetData></worksheet>`,
  };
  return zipSync(Object.fromEntries(Object.entries(files).map(([k, v]) => [k, strToU8(v)])));
}

export async function downloadXlsx(report: Report, name: string, precision: number) {
  download(`${name}.xlsx`, (await buildXlsx(report, precision)) as BlobPart,
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
}
