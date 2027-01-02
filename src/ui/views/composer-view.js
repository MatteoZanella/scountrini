// "Nuovo" view: collects the photos and PDFs of one document, shows the
// composed result, proposes fields via OCR (or the PDF's own text) and queues
// the archived file for upload.
// The whole draft is persisted, so nothing is lost if the OS kills the page
// while the camera app is open.

import { LIMITS } from '../../config.js';
import { associativeYear, formatDateIT, toISODate, yearOptions, parseISODate } from '../../core/dates.js';
import { debounce, normalizeAmount } from '../../core/format.js';
import { settings } from '../../core/settings.js';
import { sectionOptions } from '../../core/sections.js';
import { draft } from '../../storage/db.js';
import { getAccount } from '../../cloud/auth.js';
import { destination } from '../../cloud/destination.js';
import { uploadQueue } from '../../cloud/upload-queue.js';
import { importPhoto, importPdf, isPdfPage, getOcrCanvas, forgetPage, clearPageCache } from '../../document/pages.js';
import { composePages, describeComposition } from '../../document/compose.js';
import { archiveDocument } from '../../document/archive.js';
import { isPdfFile } from '../../pdf/read.js';
import { canvasToBlob, scaleCanvas } from '../../imaging/canvas.js';
import { loadOpenCV } from '../../imaging/opencv.js';
import { recognize } from '../../ocr/tesseract.js';
import { extractDateTime, extractMerchant, extractTotal, extractVat } from '../../ocr/receipt-parser.js';
import { openScanner } from '../scanner.js';
import { attachMerchantAutocomplete } from '../merchant-autocomplete.js';
import { initPhotoIntake, isAcceptedFile } from '../photo-intake.js';
import { chooseSource, initPhotoPicker } from '../photo-picker.js';
import { openViewer } from '../viewer.js';
import { withBusy } from '../busy.js';
import { askAgainOnSave } from '../storage-protection.js';
import { $, h, icon, show, toast, confirmDialog, segmented, objectUrlSlot } from '../dom.js';

const els = {
  empty: $('#empty-state'),
  editor: $('#doc-editor'),
  pages: $('#pages'),
  pageCount: $('#page-count'),
  previewImg: $('#preview-img'),
  previewBusy: $('#preview-busy'),
  previewBusyText: $('#preview-busy-text'),
  composeInfo: $('#compose-info'),
  date: $('#f-date'),
  time: $('#f-time'),
  merchant: $('#f-merchant'),
  year: $('#f-year'),
  destPath: $('#dest-path'),
  recordedBy: $('#f-recordedBy'),
  amount: $('#f-amount'),
  notes: $('#f-notes'),
  save: $('#btn-save'),
  saveLabel: $('#btn-save-label'),
};

const freshForm = () => ({
  date: toISODate(),
  time: '', // printed on the receipt: filled by OCR, never guessed
  merchant: '',
  branca: settings.get('branca') || '',
  year: 'auto',
  recordedBy: settings.get('userName') || '',
  amount: '',
  notes: '',
  touched: {},
});

const state = {
  pages: [],
  form: freshForm(),
  gps: null,
  suggestions: {},
  composite: null, // see document/compose.js; null while it does not match the pages
  composing: null, // Promise of the composition of the current pages, once started
  version: 0, // goes up at every change of the pages
};

const previewUrl = objectUrlSlot();
const thumbUrls = new Map(); // page id → object URL

// --------------------------------------------------------------------------
// Persistence
// --------------------------------------------------------------------------
// Page fields kept in the draft (see the Page typedef in document/pages.js)
const DRAFT_FIELDS = [
  ...['id', 'kind', 'source', 'thumb', 'origin', 'exif', 'ocrText', 'ocrHeights'],
  ...['rotation', 'corners', 'intensity', 'mode', 'processed'], // photos
  ...['pdfPages', 'name'], // PDFs
];

const persist = debounce(() => {
  if (!state.pages.length) return draft.clear().catch(() => {});
  const pages = state.pages.map((p) => Object.fromEntries(DRAFT_FIELDS.map((k) => [k, p[k]])));
  draft
    .save({ pages, form: state.form, gps: state.gps, savedAt: Date.now() })
    .catch((e) => console.warn('Draft not saved', e));
}, 400);

async function restoreDraft() {
  const d = await draft.load().catch(() => null);
  if (!d?.pages?.length) return;
  state.pages = d.pages;
  state.form = { ...freshForm(), ...d.form };
  state.gps = d.gps || null;
  renderAll();
  recompose();
  toast('Ho ripristinato il documento che stavi preparando');
}

// --------------------------------------------------------------------------
// Rendering
// --------------------------------------------------------------------------
const sectionControl = segmented($('#f-branca'), sectionOptions(), {
  onChange: (v) => {
    state.form.branca = v;
    settings.set('branca', v); // remembered until the user changes it
    onFormChange();
  },
});

function thumbUrl(page) {
  if (!thumbUrls.has(page.id)) thumbUrls.set(page.id, URL.createObjectURL(page.thumb));
  return thumbUrls.get(page.id);
}

function dropThumb(id) {
  const u = thumbUrls.get(id);
  if (u) URL.revokeObjectURL(u);
  thumbUrls.delete(id);
}

function renderPages() {
  const n = state.pages.length;
  els.pageCount.textContent = n ? `(${n})` : '';
  const tiles = state.pages.map((p, i) => {
    const pdf = isPdfPage(p);
    return h(
      'div.page',
      {},
      h(
        'button.page-thumb',
        { type: 'button', 'aria-label': pdf ? `Apri ${p.name}` : `Modifica foto ${i + 1}`, onclick: () => editPage(i) },
        h('img', { src: thumbUrl(p), alt: '' }),
        h('span.page-num', {}, String(i + 1)),
        pdf ? h('span.page-badge', {}, `PDF · ${p.pdfPages} pag.`) : null,
      ),
      h(
        'div.page-tools',
        {},
        h(
          'button',
          { type: 'button', 'aria-label': 'Sposta a sinistra', disabled: i === 0, onclick: () => movePage(i, -1) },
          icon('left'),
        ),
        pdf
          ? h('button', { type: 'button', 'aria-label': 'Apri', onclick: () => editPage(i) }, icon('eye'))
          : h('button', { type: 'button', 'aria-label': 'Modifica', onclick: () => editPage(i) }, icon('edit')),
        h('button', { type: 'button', 'aria-label': 'Elimina', onclick: () => removePage(i) }, icon('trash')),
      ),
    );
  });
  const canAdd = n < LIMITS.maxPagesPerDocument;
  const adders = canAdd
    ? [
        h(
          'button.page-add',
          { type: 'button', onclick: chooseSource },
          h('span.add-circle', {}, icon('plus')),
          h('span', {}, 'Aggiungi'),
        ),
      ]
    : [];
  els.pages.replaceChildren(...tiles, ...adders);
}

function currentYear() {
  return state.form.year === 'auto' ? associativeYear(state.form.date) : state.form.year;
}

function renderYearOptions() {
  const auto = associativeYear(state.form.date);
  els.year.replaceChildren(
    h('option', { value: 'auto' }, `Automatico (${auto})`),
    ...yearOptions(state.form.date).map((y) => h('option', { value: y }, y)),
  );
  els.year.value = state.form.year;
}

function renderDerived() {
  const f = state.form;
  const year = currentYear();
  const dest = destination.get();
  const path = [dest?.name || 'scontrini', year, f.branca || '…'].join(' › ');
  els.destPath.replaceChildren(icon('folder'), h('span', {}, path));
  const read = state.suggestions;
  const marks = { date: read.date === f.date, merchant: read.merchant === f.merchant, amount: read.total === f.amount };
  for (const [name, fromReceipt] of Object.entries(marks)) show($(`#${name}-mark`), fromReceipt);

  const amount = validAmount();
  els.saveLabel.textContent = amount ? `Registra ${amount} €` : 'Registra';
}

/** The amount as "12,34", or null if it is missing, zero or not a number. */
function validAmount() {
  const amount = normalizeAmount(state.form.amount);
  return amount && Number(amount.replace(',', '.')) > 0 ? amount : null;
}

function renderForm() {
  const f = state.form;
  els.date.value = f.date;
  els.time.value = f.time || '';
  els.merchant.value = f.merchant;
  els.amount.value = f.amount;
  els.notes.value = f.notes;
  els.recordedBy.value = f.recordedBy;
  sectionControl.set(f.branca);
  renderYearOptions();
  renderDerived();
}

function renderAll() {
  const has = state.pages.length > 0;
  show(els.empty, !has);
  show(els.editor, has);
  show($('#preview-card'), state.pages.length > 1); // one photo is already shown by its tile
  renderPages();
  renderForm();
}

// --------------------------------------------------------------------------
// Composition (stitching) and preview
// --------------------------------------------------------------------------
const composeSoon = debounce(() => {
  state.composing = runComposition();
}, 250);

/** Drops the current composite: it no longer matches the pages. */
function invalidateComposite() {
  composeSoon.cancel();
  state.version++;
  state.composite = null;
  state.composing = null;
}

/** To be called after every change of the pages. */
function recompose() {
  invalidateComposite();
  composeSoon();
}

async function runComposition() {
  const { version } = state;
  show(els.previewBusy, true);
  els.previewBusyText.textContent = state.pages.length > 1 ? 'Unione delle pagine…' : 'Anteprima…';
  try {
    const result = await composePages(state.pages, (msg) => {
      if (version === state.version) els.previewBusyText.textContent = msg;
    });
    if (version !== state.version) return;
    state.composite = result;
    const preview = await canvasToBlob(scaleCanvas(result.canvas, 1600), 'image/jpeg', 0.85);
    if (version !== state.version) return;
    els.previewImg.src = previewUrl.set(preview);
    els.composeInfo.textContent = composeMessage(result);
  } catch (e) {
    console.error(e);
    if (version !== state.version) return;
    state.composing = null; // saving tries again
    els.composeInfo.textContent = 'Anteprima non disponibile';
  } finally {
    if (version === state.version) show(els.previewBusy, false);
  }
}

function composeMessage(composite) {
  if (state.pages.length === 1 && composite.kind === 'image') return 'Tocca l’anteprima per ingrandirla.';
  const text = describeComposition(state.pages, composite);
  return text.charAt(0).toUpperCase() + text.slice(1) + '.';
}

/** The composite of the current pages; null if it cannot be made. */
async function ensureComposite() {
  composeSoon.cancel();
  if (!state.composite) await (state.composing ??= runComposition());
  return state.composite;
}

// --------------------------------------------------------------------------
// OCR suggestions
// --------------------------------------------------------------------------
async function runOcr(page) {
  if (!settings.get('autoOcr') || page.ocrText != null) return;
  try {
    const { text, heights } = await recognize(await getOcrCanvas(page));
    const target = state.pages.find((p) => p.id === page.id);
    if (!target) return;
    target.ocrText = text;
    target.ocrHeights = heights;
    persist();
    applySuggestions();
  } catch (e) {
    console.warn('OCR failed', e);
  }
}

function applySuggestions() {
  const read = state.pages.filter((p) => p.ocrText);
  const texts = read.map((p) => p.ocrText);
  if (!texts.length) return;
  const dt = texts.map((t) => extractDateTime(t)).find(Boolean);
  const s = {
    date: dt?.date ?? null,
    time: dt?.time ?? null,
    merchant: extractMerchant(texts[0], settings.get('merchants'), settings.get('merchantByVat'), read[0].ocrHeights),
    total: [...texts].reverse().map(extractTotal).find(Boolean) || null,
    vat: texts.map(extractVat).find(Boolean) || null,
  };
  state.suggestions = s;
  const f = state.form;
  if (s.date && !f.touched.date) f.date = s.date;
  if (s.time && !f.touched.time && !f.time) f.time = s.time;
  if (s.merchant && !f.touched.merchant && !f.merchant) f.merchant = s.merchant;
  if (s.total && !f.touched.amount) f.amount = s.total;
  persist();
  renderForm();
}

// --------------------------------------------------------------------------
// Photos
// --------------------------------------------------------------------------
/** True if the document can take more photos or PDFs; tells the user if not. */
function hasRoom() {
  if (state.pages.length < LIMITS.maxPagesPerDocument) return true;
  toast(`Massimo ${LIMITS.maxPagesPerDocument} foto o PDF per documento`, { type: 'warn' });
  return false;
}

/** Photos are accepted from paste/drop only on this view, with nothing else open. */
const acceptsPhotos = () =>
  document.body.dataset.view === 'new' &&
  !importing &&
  $('#scanner').hidden &&
  $('#busy').hidden &&
  !document.querySelector('dialog[open]');

function requestPosition() {
  if (!settings.get('saveLocation') || !navigator.geolocation || state.gps) return;
  navigator.geolocation.getCurrentPosition(
    (p) => {
      state.gps = { lat: p.coords.latitude, lon: p.coords.longitude };
      persist();
    },
    () => {},
    { enableHighAccuracy: false, timeout: 15000, maximumAge: 5 * 60_000 },
  );
}

function defaultDateFromPhoto(page) {
  const d = page.exif?.date;
  if (!d || state.form.touched.date || state.pages.length > 1) return;
  const age = Date.now() - d.getTime();
  if (age >= 0 && age < 6 * 365 * 864e5) {
    state.form.date = toISODate(d);
  }
}

let importing = false;

async function addPhotos(files, origin) {
  const picked = [...files];
  // The "File" input has no accept (so the file manager lists everything)
  const accepted = picked.filter(isAcceptedFile);
  if (picked.length && !accepted.length) {
    toast('Scegli una foto (JPG, PNG, WebP, HEIC) o un PDF', { type: 'warn' });
    return;
  }
  const list = accepted.slice(0, LIMITS.maxPagesPerDocument - state.pages.length);
  if (!list.length || importing) return;
  importing = true;
  try {
    await importPhotos(list, origin);
  } finally {
    importing = false;
  }
}

function addPage(page) {
  state.pages.push(page);
  defaultDateFromPhoto(page);
  persist();
  renderAll();
  recompose();
  if (page.ocrText)
    applySuggestions(); // a digital PDF brings its own text
  else runOcr(page);
}

/** A PDF skips the scanner: it is already a clean document. */
async function addPdf(file, origin) {
  try {
    addPage(await withBusy('Apro il PDF…', () => importPdf(file, origin)));
  } catch (e) {
    console.error(e);
    toast(e.message || 'PDF non leggibile', { type: 'error' });
  }
}

async function importPhotos(list, origin) {
  if (origin === 'camera') requestPosition();
  for (const [i, file] of list.entries()) {
    if (isPdfFile(file)) {
      await addPdf(file, origin);
      continue;
    }
    let imported;
    try {
      imported = await withBusy(i === 0 ? 'Preparo lo scanner…' : 'Carico la foto…', async (msg) => {
        await loadOpenCV();
        msg('Cerco lo scontrino nella foto…');
        return importPhoto(file, origin);
      });
    } catch (e) {
      console.error(e);
      toast(e.message || 'Foto non leggibile', { type: 'error' });
      continue;
    }
    // Same colour mode as the previous photo (the auto intensity already
    // evens out their contrast), or the stitching seam would show
    const prev = state.pages.findLast((p) => !isPdfPage(p));
    if (prev) imported.page.mode = prev.mode;
    const subtitle = list.length > 1 ? `Foto ${i + 1} di ${list.length}` : `Foto ${state.pages.length + 1}`;
    const page = await openScanner(imported.page, { subtitle, detected: imported.detected });
    if (!page) {
      forgetPage(imported.page.id);
      continue;
    }
    addPage(page);
  }
}

async function editPage(i) {
  const old = state.pages[i];
  if (isPdfPage(old)) return openViewer(old.source, old.name);
  const page = await openScanner(old, { subtitle: `Foto ${i + 1}` });
  if (!page) return;
  dropThumb(old.id);
  state.pages[i] = { ...page, ocrText: null, ocrHeights: null };
  persist();
  renderPages();
  recompose();
  runOcr(state.pages[i]);
}

function movePage(i, delta) {
  const j = i + delta;
  if (j < 0 || j >= state.pages.length) return;
  [state.pages[i], state.pages[j]] = [state.pages[j], state.pages[i]];
  persist();
  renderPages();
  recompose();
}

async function removePage(i) {
  const what = isPdfPage(state.pages[i]) ? 'questo PDF' : 'questa foto';
  const ok = await confirmDialog({ title: `Eliminare ${what}?`, ok: 'Elimina', danger: true });
  if (!ok) return;
  const [p] = state.pages.splice(i, 1);
  dropThumb(p.id);
  forgetPage(p.id);
  persist();
  renderAll();
  if (state.pages.length) recompose();
  else resetDocument();
}

function resetDocument() {
  for (const id of thumbUrls.keys()) dropThumb(id);
  clearPageCache();
  state.pages = [];
  state.form = freshForm();
  state.gps = null;
  state.suggestions = {};
  invalidateComposite();
  show(els.previewBusy, false);
  els.previewImg.removeAttribute('src');
  previewUrl.set(null);
  els.composeInfo.textContent = '';
  draft.clear().catch(() => {});
  renderAll();
}

// --------------------------------------------------------------------------
// Form + save
// --------------------------------------------------------------------------
function onFormChange() {
  persist();
  renderDerived();
}

/** Copies a field into the form; once touched, OCR no longer fills it. */
function bindField(name, event) {
  els[name].addEventListener(event, () => {
    state.form[name] = els[name].value;
    state.form.touched[name] = true;
    onFormChange();
  });
}

function validate() {
  const f = state.form;
  const errors = [];
  if (!parseISODate(f.date)) errors.push([els.date, 'Inserisci la data dello scontrino']);
  if (!validAmount()) errors.push([els.amount, 'Inserisci l’importo']);
  if (!f.merchant.trim()) errors.push([els.merchant, 'Inserisci il nome dell’esercente']);
  if (!f.branca) errors.push([$('#f-branca'), 'Scegli la branca']);
  if (!destination.get()) errors.push([null, 'Collega prima l’archivio nelle impostazioni']);
  return errors;
}

async function save() {
  askAgainOnSave(); // the receipt is about to be stored on the device
  const errors = validate();
  if (errors.length) {
    const [el, msg] = errors[0];
    toast(msg, { type: 'error' });
    el?.focus?.();
    el?.scrollIntoView?.({ block: 'center', behavior: 'smooth' });
    return;
  }
  const f = state.form;
  const account = getAccount();
  const author = {
    userName: settings.get('userName') || account?.name || 'Sconosciuto',
    account: account?.username,
    device: settings.get('deviceName') || 'Dispositivo',
  };
  try {
    await withBusy('Creo il file…', async (msg) => {
      const composite = await ensureComposite();
      if (!composite) throw new Error('Anteprima non disponibile');
      msg('Salvo sul telefono…');
      return archiveDocument({
        composite,
        pageCount: state.pages.length,
        composition: describeComposition(state.pages, composite),
        form: { ...f, year: currentYear(), amount: validAmount() },
        author,
        gps: settings.get('saveLocation') ? state.gps || state.pages.find((p) => p.exif?.gps)?.exif.gps || null : null,
      });
    });
    settings.rememberMerchant(f.merchant, state.suggestions.vat);
    resetDocument();
    toast(
      navigator.onLine ? 'Salvato. Lo trovi nel Registro.' : 'Salvato sul telefono. Riapri l’app quando torna la rete.',
      {
        type: 'success',
        timeout: 4500,
      },
    );
    uploadQueue.notifyChanged();
    uploadQueue.kick();
  } catch (e) {
    console.error(e);
    toast(`Salvataggio non riuscito: ${e.message}`, { type: 'error', timeout: 6000 });
  }
}

// --------------------------------------------------------------------------
// Wiring
// --------------------------------------------------------------------------
export function initComposer() {
  initPhotoPicker({ hasRoom, onFiles: addPhotos });
  initPhotoIntake({ isActive: acceptsPhotos, onFiles: addPhotos });

  bindField('date', 'change');
  bindField('time', 'change');
  bindField('merchant', 'input');
  bindField('year', 'change');
  bindField('amount', 'input');
  bindField('notes', 'input');
  bindField('recordedBy', 'input');
  els.date.addEventListener('change', renderYearOptions);
  els.amount.addEventListener('blur', () => {
    const n = normalizeAmount(els.amount.value);
    if (n) els.amount.value = state.form.amount = n;
    onFormChange();
  });
  attachMerchantAutocomplete(els.merchant, () => settings.get('merchants'));
  $('#doc-form').addEventListener('submit', (e) => e.preventDefault());
  els.save.addEventListener('click', save);
  $('#btn-discard').addEventListener('click', async () => {
    const ok = await confirmDialog({
      title: 'Annullare il documento?',
      body: 'Le foto e i PDF di questo documento verranno scartati.',
      ok: 'Sì, annulla',
      cancel: 'Continua',
      danger: true,
    });
    if (ok) resetDocument();
  });
  $('#preview').addEventListener('click', async () => {
    const c = state.composite;
    if (!c) return;
    const blob = await canvasToBlob(scaleCanvas(c.canvas, 4000, 12e6), 'image/jpeg', 0.9);
    openViewer(blob, `${formatDateIT(state.form.date)} · ${state.form.merchant || 'Anteprima'}`);
  });

  renderAll();
  restoreDraft();
}

/** Refreshes things that depend on settings/destination (called on view enter). */
export function refreshComposer() {
  if (!state.form.touched.recordedBy) state.form.recordedBy = settings.get('userName') || '';
  if (!state.pages.length) state.form.branca = settings.get('branca') || state.form.branca;
  renderForm();
}
