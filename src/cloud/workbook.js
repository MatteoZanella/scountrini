import { zipSync, unzipSync, strToU8, strFromU8 } from 'fflate';
import { CONFIG } from '../config.js';

const main = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const rel = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const mime = 'application/vnd.openxmlformats-officedocument.spreadsheetml.';
// XML 1.0 excludes control characters except tab and line breaks.
const escape = (value) =>
  String(value ?? '')
    // eslint-disable-next-line no-control-regex
    .replace(/[^\u0009\u000a\u000d\u0020-\ud7ff\ue000-\ufffd\u{10000}-\u{10ffff}]/gu, '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');
const text = (ref, value, style = 0) =>
  '<c r="' + ref + '" s="' + style + '" t="inlineStr"><is><t xml:space="preserve">' + escape(value) + '</t></is></c>';
const number = (ref, value, style) =>
  value == null ? `<c r="${ref}" s="${style}"/>` : `<c r="${ref}" s="${style}"><v>${value}</v></c>`;
// Excel limits HYPERLINK addresses to 255 characters.
const receiptLink = (ref, url, style) =>
  url.length > 255
    ? text(ref, url, style)
    : `<c r="${ref}" s="${style}" t="str"><f>HYPERLINK("${escape(url)}","Apri")</f><v>Apri</v></c>`;
const row = (n, cells) => `<row r="${n}">${cells.join('')}</row>`;
const relationships = (entries) =>
  '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
  entries
    .map(
      ([kind, path], i) =>
        '<Relationship Id="rId' + (i + 1) + '" Type="' + rel + '/' + kind + '" Target="' + path + '"/>',
    )
    .join('') +
  '</Relationships>';

const toLetters = (n) => (n > 26 ? toLetters(Math.floor((n - 1) / 26)) : '') + String.fromCharCode(65 + ((n - 1) % 26));
const toIndex = (letters) => [...letters].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0);

// --------------------------------------------------------------------------
// New workbooks
// --------------------------------------------------------------------------

// Cell styles of new workbooks: positions in `cellXfs` below.
const STYLE = { text: 0, date: 1, euro: 2, link: 3, head: 4, headRight: 5, headCenter: 6 };

// Column of a section sheet: title, width (0 = hidden) and style of its cells.
const COLUMNS = [
  ['Data', 13, STYLE.date],
  ['Esercente', 26, STYLE.text],
  ['Descrizione', 40, STYLE.text],
  ['Importo', 14, STYLE.euro],
  ['Scontrino', 12, STYLE.link],
  ['Registrato da', 22, STYLE.text],
  ['ID', 0, STYLE.text],
  ['File', 0, STYLE.text],
].map(([name, width, style], i) => ({ name, width, style, letter: toLetters(i + 1) }));
const AMOUNT = COLUMNS.find((c) => c.name === 'Importo').letter;
const LAST = COLUMNS.at(-1).letter;

// Tab colours: those of the sections in the app (styles/tokens.css).
const TAB_COLORS = { LC: 'FFFDC500', EG: 'FF21A067', RS: 'FFE74030' };
const BRAND = 'FF462678';

function styles() {
  const euro = '#,##0.00 &quot;€&quot;';
  const center = '<alignment horizontal="center"/>';
  const right = '<alignment horizontal="right"/>';
  // number format, font, fill, alignment: in the order of STYLE
  const formats = [
    [0, 0, 0],
    [164, 0, 0, center],
    [165, 0, 0],
    [0, 2, 0, center],
    [0, 1, 2],
    [0, 1, 2, right],
    [0, 1, 2, center],
  ];
  const font = (color, extra = '') =>
    `<font>${extra}<sz val="11"/>${color ? `<color rgb="${color}"/>` : ''}<name val="Calibri"/></font>`;
  const line = (side) => `<${side} style="thin"><color rgb="FFE3DEEC"/></${side}>`;
  const dxf = (fill, color) =>
    `<dxf>${color ? `<font><b/><color rgb="${color}"/></font>` : ''}<fill><patternFill patternType="solid"><fgColor rgb="${fill}"/><bgColor rgb="${fill}"/></patternFill></fill></dxf>`;
  return `<styleSheet xmlns="${main}">
 <numFmts count="2"><numFmt numFmtId="164" formatCode="dd/mm/yyyy"/><numFmt numFmtId="165" formatCode="${euro}"/></numFmts>
 <fonts count="3">${font()}${font('FFFFFFFF', '<b/>')}${font(BRAND, '<u/>')}</fonts>
 <fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="${BRAND}"/><bgColor indexed="64"/></patternFill></fill></fills>
 <borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>
 <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
 <cellXfs count="${formats.length}">${formats.map(([num, f, fill, align]) => `<xf numFmtId="${num}" fontId="${f}" fillId="${fill}" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1"${align ? ` applyAlignment="1">${align}</xf>` : '/>'}`).join('')}</cellXfs>
 <cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
 <dxfs count="3">${dxf(BRAND, 'FFFFFFFF')}${dxf('FFF6F3FB')}<dxf><border>${['left', 'right', 'top', 'bottom', 'horizontal'].map(line).join('')}</border></dxf></dxfs>
 <tableStyles count="1"><tableStyle name="Scountrini" pivot="0" count="3"><tableStyleElement type="wholeTable" dxfId="2"/><tableStyleElement type="headerRow" dxfId="0"/><tableStyleElement type="secondRowStripe" dxfId="1"/></tableStyle></tableStyles></styleSheet>`;
}
const tableName = (code) => 'Spese_' + code;

function table(id, code) {
  const name = tableName(code);
  const column = ({ name }, i) => `<tableColumn id="${i + 1}" name="${name}"/>`;
  return `<table xmlns="${main}" id="${id}" name="${name}" displayName="${name}" ref="A1:${LAST}2" totalsRowShown="0">
 <autoFilter ref="A1:${LAST}2"/>
 <tableColumns count="${COLUMNS.length}">${COLUMNS.map(column).join('')}</tableColumns>
 <tableStyleInfo name="Scountrini" showFirstColumn="0" showLastColumn="0" showRowStripes="1" showColumnStripes="0"/></table>`;
}

function section(code) {
  const headStyle = { [STYLE.euro]: STYLE.headRight, [STYLE.text]: STYLE.head };
  const heads = COLUMNS.map((c) => text(c.letter + 1, c.name, headStyle[c.style] ?? STYLE.headCenter));
  // Empty starter row: a table needs one, and it carries the cell styles
  const starter = COLUMNS.map((c) => number(c.letter + 2, null, c.style));
  // Columns have a style too, for the rows people type below the last one
  const cols = COLUMNS.map(
    ({ width, style }, i) =>
      `<col min="${i + 1}" max="${i + 1}" width="${width || 16}" customWidth="1"${style ? ` style="${style}"` : ''}${width ? '' : ' hidden="1"'}/>`,
  );
  return `<worksheet xmlns="${main}" xmlns:r="${rel}"><sheetPr><tabColor rgb="${TAB_COLORS[code] ?? BRAND}"/><pageSetUpPr fitToPage="1"/></sheetPr>
 <sheetViews><sheetView showGridLines="0" workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>
 <cols>${cols.join('')}</cols>
 <sheetData>${row(1, heads)}${row(2, starter)}</sheetData>
 <dataValidations count="1"><dataValidation type="decimal" operator="greaterThan" allowBlank="1" showErrorMessage="1" errorTitle="Importo non valido" error="Inserisci un importo maggiore di zero, ad esempio 12,50." sqref="${AMOUNT}2:${AMOUNT}1048576"><formula1>0</formula1></dataValidation></dataValidations>
 <pageMargins left="0.4" right="0.4" top="0.5" bottom="0.5" header="0.3" footer="0.3"/>
 <pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"/>
 <tableParts count="1"><tablePart r:id="rId1"/></tableParts></worksheet>`;
}

function create() {
  const files = {};
  const put = (path, xml) => (files[path] = strToU8(xml));
  const sheets = CONFIG.sections.map(({ code }, i) => [code, 'worksheets/sheet' + (i + 1) + '.xml']);
  const parts = [
    ['workbook.xml', 'sheet.main'],
    ['styles.xml', 'styles'],
    ...sheets.map(([, path]) => [path, 'worksheet']),
    ...CONFIG.sections.map((_, i) => ['tables/table' + (i + 1) + '.xml', 'table']),
  ];
  put(
    '[Content_Types].xml',
    `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>${parts.map(([path, type]) => `<Override PartName="/xl/${path}" ContentType="${mime}${type}+xml"/>`).join('')}</Types>`,
  );
  put('_rels/.rels', relationships([['officeDocument', 'xl/workbook.xml']]));
  put(
    'xl/_rels/workbook.xml.rels',
    relationships([['styles', 'styles.xml'], ...sheets.map(([, path]) => ['worksheet', path])]),
  );
  const tabs = sheets.map(([code], i) => `<sheet name="${code}" sheetId="${i + 1}" r:id="rId${i + 2}"/>`);
  // Printed sheets repeat the column titles on every page
  const titles = CONFIG.sections.map(
    ({ code }, i) => `<definedName name="_xlnm.Print_Titles" localSheetId="${i}">'${code}'!$1:$1</definedName>`,
  );
  put(
    'xl/workbook.xml',
    `<workbook xmlns="${main}" xmlns:r="${rel}"><sheets>${tabs.join('')}</sheets><definedNames>${titles.join('')}</definedNames><calcPr calcId="0" fullCalcOnLoad="1"/></workbook>`,
  );
  put('xl/styles.xml', styles());
  CONFIG.sections.forEach(({ code }, i) => {
    const id = i + 1;
    put('xl/' + sheets[i][1], section(code));
    put('xl/worksheets/_rels/sheet' + id + '.xml.rels', relationships([['table', '../tables/table' + id + '.xml']]));
    put('xl/tables/table' + id + '.xml', table(id, code));
  });
  return files;
}

// --------------------------------------------------------------------------
// Excel can change the part names and reorder columns when saving.
const invalid = (message = 'Controlla i nomi dei fogli e le intestazioni delle colonne nel file Excel.') => {
  throw new Error('Formato del file delle spese non riconosciuto. ' + message);
};
const attrs = (tag, key) => tag.match(new RegExp('\\s' + key + '="([^"]*)"'))?.[1];
const tags = (xml, name) => xml.match(new RegExp('<' + name + '\\b[^>]*>', 'g')) || [];

/** The parts of a workbook, read by sheet name. */
function openBook(files) {
  const read = (path) => (files[path] ? strFromU8(files[path]) : invalid());
  const book = read('xl/workbook.xml');
  const shared = files['xl/sharedStrings.xml'] ? read('xl/sharedStrings.xml') : '';
  const strings = [...shared.matchAll(/<si\s*\/>|<si\b[^>]*>([\s\S]*?)<\/si>/g)].map((m) =>
    (m[1] ?? '').replace(/<[^>]*>/g, ''),
  );

  // Excel rewrites part names and relationship IDs when a user saves a workbook.
  function related(source, id) {
    const dir = source.slice(0, source.lastIndexOf('/') + 1);
    const links = read(dir + '_rels/' + source.slice(dir.length) + '.rels');
    const link = tags(links, 'Relationship').find((t) => attrs(t, 'Id') === id);
    if (!link || attrs(link, 'TargetMode') === 'External') invalid();
    return new URL(attrs(link, 'Target'), 'https://package/' + source).pathname.slice(1);
  }

  function parseCell(xml) {
    const tag = /^<c\b[^>]*>/.exec(xml)[0];
    const ref = /^([A-Z]+)(\d+)$/.exec(attrs(tag, 'r') ?? '') ?? invalid();
    const type = attrs(tag, 't');
    const raw = xml.replace(/<f\b[^>]*?(?:\/>|>[\s\S]*?<\/f>)/, '').replace(/<[^>]*>/g, '');
    return {
      xml,
      col: ref[1],
      type,
      style: attrs(tag, 's'),
      value: type === 's' ? (strings[Number(raw)] ?? '') : raw,
      formula: /<f\b/.test(xml),
    };
  }

  /** Rows of a sheet: number → { start, end, tag, cells: column → cell }. */
  function rowsOf(xml) {
    const rows = new Map();
    for (const m of xml.matchAll(/(<row\b[^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g)) {
      const cells = (m[2] ?? '').match(/<c\b[^>]*?(?:\/>|>[\s\S]*?<\/c>)/g) ?? [];
      rows.set(Number(attrs(m[1], 'r')), {
        start: m.index,
        end: m.index + m[0].length,
        tag: m[1] + '>',
        cells: new Map(cells.map(parseCell).map((c) => [c.col, c])),
      });
    }
    return rows;
  }

  function sheetNamed(name) {
    const tab = tags(book, 'sheet').find((tag) => attrs(tag, 'name') === name);
    if (!tab) return null;
    const path = related('xl/workbook.xml', attrs(tab, 'r:id'));
    const xml = read(path);
    return { path, xml, rows: rowsOf(xml) };
  }

  function ledger(code) {
    const page = sheetNamed(code) ?? invalid(`Non trovo il foglio "${code}".`);
    const parts = tags(page.xml, 'tablePart');
    if (parts.length !== 1) invalid(`Il foglio “${code}” deve contenere una sola tabella delle spese.`);
    const path = related(page.path, attrs(parts[0], 'r:id'));
    const xml = read(path);
    const [tag] = tags(xml, 'table');
    const range = tag && attrs(tag, 'ref');
    const [, first, from, last, to] = /^([A-Z]+)(\d+):([A-Z]+)(\d+)$/.exec(range) ?? invalid();
    if (Number(attrs(tag, 'totalsRowCount')) > 0)
      invalid(`Disattiva la riga dei totali nella tabella del foglio “${code}” e riprova.`);
    const columns = new Map(tags(xml, 'tableColumn').map((t, i) => [attrs(t, 'name'), toLetters(toIndex(first) + i)]));
    if (columns.size !== toIndex(last) - toIndex(first) + 1 || Number(to) < Number(from)) invalid();
    for (const { name } of COLUMNS) {
      if (!columns.has(name)) invalid(`Nel foglio “${code}” manca la colonna “${name}”.`);
    }
    const filter = tags(xml, 'autoFilter')[0];
    if (filter && attrs(filter, 'ref') !== range) invalid('Il filtro deve coprire tutta la tabella delle spese.');
    return { page, columns, head: Number(from), end: Number(to), path, xml, range, corner: first + from + ':' + last };
  }
  return { book, ledger };
}

const byColumn = (a, b) => toIndex(a.col) - toIndex(b.col);
const rowXml = (tag, cells) =>
  tag +
  [...cells.values()]
    .sort(byColumn)
    .map((c) => c.xml)
    .join('') +
  '</row>';

/** Replaces row `n` of a sheet, or inserts it in its place. */
function putRow(xml, rows, n, content) {
  const same = rows.get(n);
  if (same) return xml.slice(0, same.start) + content + xml.slice(same.end);
  const next = [...rows].filter(([k]) => k > n).sort(([a], [b]) => a - b)[0];
  const at = next ? next[1].start : xml.indexOf('</sheetData>');
  return xml.slice(0, at) + content + xml.slice(at);
}

/**
 * Adds an expense to the workbook of its year (a new one if `bytes` is null).
 * Returns the new bytes, or null if it was already recorded.
 */
export function addExpense(bytes, job) {
  const day = Date.parse(job.date + 'T00:00:00Z') / 86400000 + 25569;
  const amount = Number(job.amount.replace(',', '.'));
  if (!Number.isFinite(day) || !Number.isFinite(amount) || amount <= 0)
    throw new Error('Controlla la data e l’importo dello scontrino.');

  let files;
  try {
    files = bytes ? unzipSync(bytes) : create();
  } catch {
    invalid('Verifica che il file si apra in Excel e che non richieda una password.');
  }
  const workbook = openBook(files);
  if (/date1904="(1|true)"/.test(workbook.book)) invalid();
  const entries = workbook.ledger(job.branca);
  const { page, columns, head, end } = entries;
  const { rows } = page;
  const valueAt = (cells, name) => cells.get(columns.get(name))?.value;
  const occupied = (cells) =>
    [...columns.values()].some((col) => {
      const cell = cells?.get(col);
      return cell?.formula || cell?.value;
    });
  // Only the table owns expense records. Reuse an empty last row, otherwise
  // extend by exactly one row. Never import or move neighbouring cells.
  const styles = new Map();
  for (const [k, { cells }] of rows) {
    if (k <= head || k > end) continue;
    if (valueAt(cells, 'ID') === job.id || (job.remoteId && valueAt(cells, 'File') === job.remoteId)) return null;
    for (const [col, cell] of cells) if (cell.style != null) styles.set(col, cell.style);
  }
  const n = end === head || occupied(rows.get(end)?.cells) ? end + 1 : end;
  if (n > 1048576 || !page.xml.includes('</sheetData>')) invalid();
  const existing = rows.get(n);
  if (n > end && occupied(existing?.cells))
    invalid(`Nel foglio “${job.branca}” la riga ${n} è occupata. Sposta i dati a lato della tabella e riprova.`);
  const cells = new Map(existing?.cells);
  const values = {
    Data: day,
    Esercente: job.merchant,
    Descrizione: job.meta?.notes,
    Importo: amount,
    Scontrino: /^https:\/\/[^"\s]+$/.test(job.webUrl || '') ? job.webUrl : '',
    'Registrato da': job.meta?.recordedBy || job.meta?.userName,
    ID: job.id,
    File: job.remoteId,
  };
  for (const { name, style } of COLUMNS) {
    const col = columns.get(name);
    const ref = col + n;
    const value = values[name];
    const format = styles.get(col) ?? style;
    let xml;
    if (name === 'Scontrino' && value) xml = receiptLink(ref, value, format);
    else if (typeof value === 'number' || !value) xml = number(ref, value === '' ? null : value, format);
    else xml = text(ref, value, format);
    cells.set(col, { col, xml });
  }
  const content = rowXml(existing?.tag ?? `<row r="${n}">`, cells);
  const xml = putRow(page.xml, rows, n, content);
  files[page.path] = strToU8(xml.replace(/<dimension\b[^>]*\/>/, ''));
  if (n > end) {
    const extended = entries.xml.replace(/<(?:table|autoFilter)\b[^>]*>/g, (tag) =>
      tag.replace(`ref="${entries.range}"`, `ref="${entries.corner}${n}"`),
    );
    files[entries.path] = strToU8(extended);
  }
  return zipSync(files);
}
