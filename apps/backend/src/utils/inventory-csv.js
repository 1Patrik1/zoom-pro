import { HttpError } from './http-error.js';

export const MAX_CSV_ROWS = 1000;
export const MAX_IMPORT_BYTES = 256 * 1024;
export const MAX_EXPORT_BYTES = 2 * 1024 * 1024;
export const INVENTORY_CSV_COLUMNS = ['name', 'code', 'quantity', 'unit', 'minQuantity', 'location', 'category'];
const REQUIRED_COLUMNS = ['name', 'quantity', 'unit'];
const DECIMAL = /^(?:\d+(?:\.\d+)?|\.\d+)(?:[eE][+-]?\d+)?$/;

// Records retain the physical line where they begin, including after multiline fields.
function parseRecords(csv) {
  const records = [];
  let fields = [], field = '', state = 'start', line = 1, rowNumber = 1;
  function pushField() {
    fields.push(field);
    field = '';
    state = 'start';
  }
  function pushRecord() {
    // Ignore physically empty lines, not explicitly empty fields such as "" or ",".
    if (fields.length || state !== 'start') {
      pushField();
      if (records.length >= MAX_CSV_ROWS + 1) throw new HttpError(413, `CSV smí obsahovat nejvýše ${MAX_CSV_ROWS} datových řádků.`);
      records.push({ rowNumber, fields });
      fields = [];
    }
  }
  const badQuote = () => new HttpError(422, `Neplatné uvozovky CSV na řádku ${line}.`);

  for (let i = 0; i < csv.length; i++) {
    const ch = csv[i];
    if (state === 'quoted' && ch === '"') {
      if (csv[i + 1] === '"') { field += '"'; i++; }
      else state = 'closed';
    } else if (ch === '\n' || ch === '\r') {
      const newline = ch === '\r' && csv[i + 1] === '\n' ? ch + csv[++i] : ch;
      if (state === 'quoted') field += newline;
      else { pushRecord(); rowNumber = line + 1; }
      line++;
    } else if (state === 'quoted') field += ch;
    else if (ch === ',') pushField();
    else if (ch === '"') {
      if (state !== 'start') throw badQuote();
      state = 'quoted';
    } else {
      if (state === 'closed') throw badQuote();
      field += ch;
      state = 'plain';
    }
  }
  if (state === 'quoted') throw badQuote();
  pushRecord();
  return records;
}

export function validateInventoryCsv(csvText) {
  if (Buffer.byteLength(csvText, 'utf8') > MAX_IMPORT_BYTES) throw new HttpError(413, 'CSV přesahuje limit 256 KiB.');
  if (/[\u0000\uFFFD]/u.test(csvText) || !csvText.isWellFormed()) throw new HttpError(422, 'Použijte textové CSV v kódování UTF-8.');
  const [header, ...records] = parseRecords(csvText.replace(/^\uFEFF/, ''));
  const columns = header?.fields.map((field) => field.trim()) || [];
  if (!REQUIRED_COLUMNS.every((field) => columns.includes(field)) ||
      columns.some((field) => !INVENTORY_CSV_COLUMNS.includes(field)) || new Set(columns).size !== columns.length) {
    throw new HttpError(422, 'CSV musí mít jedinečné sloupce name, quantity, unit; volitelné jsou code, minQuantity, location a category. Oddělovač musí být čárka.');
  }
  if (!records.length) throw new HttpError(422, 'CSV neobsahuje žádné datové řádky.');

  return records.map(({ rowNumber, fields }) => {
    const messages = [];
    if (fields.length !== columns.length) {
      messages.push(`Počet buněk neodpovídá hlavičce (očekáváno ${columns.length}).`);
    } else {
      columns.forEach((column, index) => {
        const value = fields[index].trim();
        if (column === 'quantity' || column === 'minQuantity') {
          if ((!value && column === 'quantity') || (value && (!DECIMAL.test(value) || !Number.isFinite(Number(value))))) {
            messages.push(`${column}: očekává se konečné nezáporné číslo (desetinná tečka).`);
          }
        } else if (column === 'name' && value.length < 2) messages.push('name: zadejte nejméně 2 znaky.');
        else if (column === 'unit' && !value) messages.push('unit: povinná hodnota.');
        else if (value.length > 255) messages.push(`${column}: nejvýše 255 znaků.`);
      });
    }
    return { rowNumber, status: messages.length ? 'ERROR' : 'VALID', messages };
  });
}

function csvCell(value) {
  if (typeof value === 'number') return String(value);
  let text = value == null ? '' : String(value);
  // Quote all text and neutralize spreadsheet formulas even after invisible prefixes.
  if (/^[\t\r\n]|^[\s\p{Cc}\p{Cf}]*[=+\-@＝＋－＠]/u.test(text)) text = `'${text}`;
  return `"${text.replaceAll('"', '""')}"`;
}

export function createInventoryCsv(rows) {
  if (rows.length > MAX_CSV_ROWS) throw new HttpError(422, `Sklad přesahuje limit ${MAX_CSV_ROWS} položek pro CSV export.`);
  if (rows.some(({ item }) => !item)) throw new HttpError(422, 'Sklad obsahuje položku s příliš dlouhými textovými údaji pro CSV export.');
  if (rows.some(({ item }) => !Number.isFinite(item.quantity) || !Number.isFinite(item.minQuantity))) {
    throw new HttpError(422, 'Sklad obsahuje neplatnou číselnou hodnotu.');
  }
  const lines = rows.map(({ item }) => INVENTORY_CSV_COLUMNS.map((column) => csvCell(item[column])).join(','));
  const file = Buffer.from([INVENTORY_CSV_COLUMNS.join(','), ...lines, ''].join('\r\n'), 'utf8');
  if (file.length > MAX_EXPORT_BYTES) throw new HttpError(422, 'CSV export přesahuje limit 2 MiB.');
  return file;
}
