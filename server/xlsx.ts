import ExcelJS from 'exceljs';

export async function buildWorkbook(sheets: Record<string, Record<string, unknown>[]>) {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Race Timekeeping System';
  for (const [name, rows] of Object.entries(sheets)) {
    const safeName = name.replace(/[\\/*?:\[\]]/g, '-').slice(0, 31) || 'Sheet';
    const sheet = workbook.addWorksheet(safeName);
    if (rows.length === 0) {
      sheet.addRow(['No data']);
      continue;
    }
    const headers = Array.from(new Set(rows.flatMap((row) => Object.keys(row))));
    sheet.addRow(headers);
    rows.forEach((row) => sheet.addRow(headers.map((header) => row[header] ?? '')));
    sheet.columns = headers.map((header) => ({ header, key: header, width: Math.max(header.length + 2, 14) }));
    sheet.getRow(1).font = { bold: true };
    sheet.views = [{ state: 'frozen', ySplit: 1 }];
  }
  return workbook;
}
