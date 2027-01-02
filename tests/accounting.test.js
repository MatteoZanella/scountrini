import { expect, it } from 'vitest';
import { strFromU8, unzipSync, zipSync, strToU8 } from 'fflate';
import { addExpense } from '../src/cloud/workbook.js';

const job = {
  year: '2026-2027',
  date: '2026-11-10',
  branca: 'EG',
  amount: '12,30',
  merchant: '=Lidl & Co',
  id: 'a',
  remoteId: 'doc',
  webUrl: 'https://example.org/a',
};
const second = { ...job, id: 'b', remoteId: 'file2' };
const page = 'xl/worksheets/sheet2.xml';
const tablePath = 'xl/tables/table2.xml';

const part = (bytes, path) => strFromU8(unzipSync(bytes)[path]);
/** The workbook with one of its parts changed, as if by hand in Excel. */
function edited(bytes, path, change) {
  const files = unzipSync(bytes);
  const before = strFromU8(files[path]);
  const after = change(before);
  expect(after).not.toBe(before);
  files[path] = strToU8(after);
  return zipSync(files);
}
const cell = (bytes, ref, path = page) =>
  new RegExp(`<c r="${ref}"[^>]*?(?:/>|>.*?</c>)`).exec(part(bytes, path))?.[0] ?? '';
const result = (...args) => cell(...args).match(/<v>(.*?)<\/v>/)?.[1];
const typed = (rows) => (xml) => xml.replace('</sheetData>', () => rows + '</sheetData>');

it('creates section tabs, appends typed expenses and deduplicates retries', () => {
  const first = addExpense(null, job);
  expect(addExpense(first, job)).toBeNull();
  expect(addExpense(first, { ...job, id: 'b' })).toBeNull();
  const next = addExpense(first, second);
  expect(cell(next, 'B3')).toContain('=Lidl &amp; Co');
  expect(result(next, 'D3')).toBe('12.3');
  expect(cell(next, 'E3')).toContain('HYPERLINK');
  expect(part(next, 'xl/worksheets/sheet1.xml')).not.toContain('Lidl');
});

it('names the column that is missing', () => {
  const broken = edited(addExpense(null, job), tablePath, (xml) => xml.replace('name="Importo"', 'name="Altro"'));
  expect(() => addExpense(broken, second)).toThrow('manca la colonna “Importo”');
});

it('extends the table and its filter, only in the section of the expense', () => {
  const next = addExpense(addExpense(null, job), second);
  expect(part(next, tablePath).match(/ref="A1:H3"/g)).toHaveLength(2);
  expect(part(next, 'xl/tables/table1.xml')).toContain('ref="A1:H2"');
});

it('has no calculated totals and only accepts positive expenses', () => {
  const first = addExpense(null, job);
  expect(part(first, tablePath)).not.toMatch(/Totale|calculatedColumnFormula/);
  expect(part(first, page)).toContain('operator="greaterThan"');
  for (const amount of ['0', '-1,20']) expect(() => addExpense(null, { ...job, amount })).toThrow('importo');
});

it('keeps merchant, description and who recorded the expense apart', () => {
  const first = addExpense(null, { ...job, meta: { notes: 'viveri', recordedBy: 'Anna' } });
  expect(cell(first, 'B2')).toContain('>=Lidl &amp; Co<');
  expect(cell(first, 'C2')).toContain('>viveri<');
  expect(cell(first, 'F2')).toContain('>Anna<');
});

it('writes a link too long for a formula as plain text', () => {
  const webUrl = 'https://example.org/' + 'a'.repeat(250);
  const link = cell(addExpense(null, { ...job, webUrl }), 'E2');
  expect(link).toContain(webUrl);
  expect(link).not.toContain('<f>');
});

it('resolves shared strings and takes the styles Excel renumbered from the rows above', () => {
  const files = unzipSync(addExpense(null, job));
  files['xl/sharedStrings.xml'] = strToU8('<sst><si/><si><t>doc</t></si></sst>');
  files[page] = strToU8(
    strFromU8(files[page])
      .replace(/<c r="H2".*?<\/c>/, '<c r="H2" t="s"><v>1</v></c>')
      .replace('<c r="A2" s="1">', '<c r="A2" s="17">'),
  );
  const saved = zipSync(files);
  expect(addExpense(saved, { ...job, id: 'retry' })).toBeNull();
  expect(cell(addExpense(saved, second), 'A3')).toContain('s="17"');
});

it('leaves side notes and later rows alone', () => {
  const first = edited(
    addExpense(null, job),
    page,
    typed('<row r="3"><c r="M3"><v>7</v></c></row><row r="20"><c r="D20"><v>42</v></c></row>'),
  );
  const next = addExpense(first, second);
  expect(result(next, 'M3')).toBe('7');
  expect(result(next, 'D3')).toBe('12.3');
  expect(result(next, 'D20')).toBe('42');
  expect(part(next, tablePath)).toContain('ref="A1:H3"');
});

it.each(['<c r="D3"><f>10+5</f></c>', '<c r="D3"><v>20</v></c>', '<c r="H3" t="inlineStr"><is><t>file2</t></is></c>'])(
  'refuses to absorb or overwrite an occupied row outside the table: %s',
  (content) => {
    const first = edited(addExpense(null, job), page, typed('<row r="3">' + content + '</row>'));
    expect(() => addExpense(first, second)).toThrow('riga 3');
  },
);

it('preserves a formula with no cached result inside the table', () => {
  const first = edited(addExpense(null, job), page, typed('<row r="3"><c r="D3"><f>10+5</f></c></row>'));
  const extended = edited(first, tablePath, (xml) => xml.replaceAll('A1:H2', 'A1:H3'));
  const next = addExpense(extended, second);
  expect(cell(next, 'D3')).toContain('<f>10+5</f>');
  expect(result(next, 'D4')).toBe('12.3');
});

it('finds the columns by name when the group adds its own', () => {
  const table = (xml) =>
    xml
      .replaceAll('A1:H2', 'A1:I2')
      .replace('</tableColumns>', '<tableColumn id="9" name="Categoria"/></tableColumns>');
  const next = addExpense(edited(addExpense(null, job), tablePath, table), second);
  expect(part(next, tablePath).match(/ref="A1:I3"/g)).toHaveLength(2);
  expect(result(next, 'D3')).toBe('12.3');
});

it('does not overwrite a totals row or guess where a renamed section went', () => {
  const totals = edited(addExpense(null, job), tablePath, (xml) =>
    xml.replace('totalsRowShown="0"', 'totalsRowCount="1"'),
  );
  expect(() => addExpense(totals, second)).toThrow('riga dei totali');
  expect(() => addExpense(totals, { ...second, branca: 'OTHER' })).toThrow('Non trovo il foglio "OTHER"');
});

it('refuses sheets without a table', () => {
  const plain = edited(addExpense(null, job), page, (xml) => xml.replace(/<tableParts.*?<\/tableParts>/, ''));
  expect(() => addExpense(plain, second)).toThrow('una sola tabella');
});
