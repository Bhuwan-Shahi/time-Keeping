import { parse } from 'csv-parse/sync';

export type CsvRow = Record<string, string>;

export function parseCsv(text: string): CsvRow[] {
  const normalized = text.replace(/^\uFEFF/, '');
  return parse(normalized, {
    columns: true,
    skip_empty_lines: true,
    trim: true,
    relax_column_count: true,
  }) as CsvRow[];
}

export function toCsv(rows: Record<string, unknown>[]) {
  if (rows.length === 0) {
    return '';
  }
  const headers = Array.from(new Set(rows.flatMap((row) => Object.keys(row))));
  const escape = (value: unknown) => {
    const text = value == null ? '' : String(value);
    if (/[",\n]/.test(text)) {
      return `"${text.replaceAll('"', '""')}"`;
    }
    return text;
  };
  return [headers.join(','), ...rows.map((row) => headers.map((header) => escape(row[header])).join(','))].join('\n');
}
