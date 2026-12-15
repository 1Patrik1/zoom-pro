import { describe, expect, it } from 'vitest';
import { createInventoryCsv, validateInventoryCsv } from './inventory-csv.js';

describe('inventory CSV', () => {
  it('reads BOM, CRLF, escaped quotes, commas, blank lines, and physical record numbers', () => {
    const csv = '\uFEFFunit,name,quantity,code\r\nks,"Koleno, 90°\r\n typ ""A""",2,SKU\r\n\r\n,,0x10,\r\nshort,row\r\n';
    const rows = validateInventoryCsv(csv);
    expect(rows[0]).toEqual({ rowNumber: 2, status: 'VALID', messages: [] });
    expect(rows[1]).toMatchObject({ rowNumber: 5, status: 'ERROR', messages: [expect.stringContaining('unit'), expect.stringContaining('name'), expect.stringContaining('quantity')] });
    expect(rows[2]).toMatchObject({ rowNumber: 6, status: 'ERROR' });
  });

  it.each(['', 'name,unit,quantity\n', 'name;unit;quantity\nAb;ks;1', 'name,unit,quantity,name\nAb,ks,1,Ab',
    'name,unit,quantity,companyId\nAb,ks,1,x', 'name,unit,quantity\n"Ab,ks,1', 'name,unit,quantity\n"Ab"x,ks,1',
    'name,unit,quantity\nA\u0000,ks,1', 'name,unit,quantity\nA\uD800,ks,1'])(
    'rejects malformed or unsupported files: %j', (csv) => {
      expect(() => validateInventoryCsv(csv)).toThrow(expect.objectContaining({ status: 422 }));
    }
  );

  it.each(['-1', '1e999', 'Infinity', 'NaN', '0x10', '', '=2'])('reports invalid quantities: %j', (value) => {
    expect(validateInventoryCsv(`name,unit,quantity\nPipe,ks,${value}`)[0].status).toBe('ERROR');
  });

  it('rejects oversized files without truncating, and accepts exactly 1,000 rows', () => {
    const csv = `name,unit,quantity\n${'Pipe,ks,1\n'.repeat(1000)}`;
    expect(validateInventoryCsv(csv)).toHaveLength(1000);
    expect(() => validateInventoryCsv(`${csv}Pipe,ks,1`)).toThrow(expect.objectContaining({ status: 413 }));
    expect(() => validateInventoryCsv('č'.repeat(131_073))).toThrow(expect.objectContaining({ status: 413 }));
  });

  it('quotes delimiters, doubles quotes, prefixes formula-like text, and leaves numbers numeric', () => {
    const csv = createInventoryCsv([{ item: { name: ' =1', code: '+001', quantity: -2, unit: 'ks', minQuantity: 0,
      location: 'Řádek, "A"\r\nB', category: '\u200B＠code' } }]).toString();
    expect(csv).toBe('name,code,quantity,unit,minQuantity,location,category\r\n"\' =1","\'+001",-2,"ks",0,"Řádek, ""A""\r\nB","\'\u200B＠code"\r\n');
  });

  it('handles empty inventory and rejects oversized or invalid export input', () => {
    expect(createInventoryCsv([]).toString()).toBe('name,code,quantity,unit,minQuantity,location,category\r\n');
    expect(() => createInventoryCsv(Array(1001).fill({}))).toThrow(expect.objectContaining({ status: 422 }));
    expect(() => createInventoryCsv([{ item: { quantity: 'Infinity', minQuantity: 0 } }])).toThrow(expect.objectContaining({ status: 422 }));
    expect(() => createInventoryCsv([{ item: null }])).toThrow(expect.objectContaining({ status: 422 }));
  });
});
