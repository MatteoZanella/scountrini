// The buttons that add photos and PDFs to a document: camera (or webcam),
// gallery, files and clipboard. Paste and drag and drop are in photo-intake.js.

import { isAndroid, isFirefoxAndroid } from '../core/device.js';
import { canReadClipboardImages, readClipboardImages } from './photo-intake.js';
import { canUseWebcam, captureFromWebcam, hasSystemCamera } from './webcam.js';
import { $, h, icon, openDialog, show, toast } from './dom.js';

const inputs = { camera: $('#in-camera'), gallery: $('#in-gallery'), files: $('#in-files') };

let hasRoom = () => true;
let onFiles = () => {};

/**
 * Labels of the picker buttons this browser can tell apart (null: not shown).
 * - Android (Chrome, Samsung…): camera app, photo picker (Google Foto…), files.
 * - Firefox for Android ignores `capture` and has no photo picker: every image
 *   input opens the same chooser (camera or files), so a single button.
 * - iOS: camera app; the image input's menu offers Photos and Files.
 * - Desktop: webcam; one file dialog.
 */
function photoSources() {
  if (isFirefoxAndroid()) return { camera: null, gallery: 'Aggiungi foto', files: null };
  if (isAndroid()) return { camera: 'Scatta foto', gallery: 'Galleria', files: 'File' };
  if (hasSystemCamera()) return { camera: 'Scatta foto', gallery: 'Galleria', files: null };
  return { camera: 'Scatta foto', gallery: 'Scegli file', files: null };
}

/** Opens a source: 'camera', 'gallery', 'files' or 'paste'. */
async function pick(source) {
  if (!hasRoom()) return;
  if (source === 'paste') return pasteFromClipboard();
  // Desktop browsers ignore `capture`: there the webcam stands in
  if (source === 'camera' && !hasSystemCamera() && canUseWebcam()) {
    const file = await captureFromWebcam();
    if (file) onFiles([file], 'camera');
    return;
  }
  inputs[source].value = '';
  inputs[source].click();
}

async function pasteFromClipboard() {
  let files;
  try {
    files = await readClipboardImages();
  } catch (e) {
    console.warn('Clipboard read failed', e);
    toast(
      e.name === 'NotAllowedError'
        ? 'Il browser non ha permesso di leggere gli appunti'
        : 'Non riesco a leggere gli appunti: prova con Ctrl+V',
      { type: 'warn' },
    );
    return;
  }
  if (!files.length) {
    toast('Negli appunti non c’è una foto: copiane una e riprova', { type: 'warn' });
    return;
  }
  onFiles(files, 'clipboard');
}

/** One "+" for further photos; the source is picked in a small sheet. */
export async function chooseSource() {
  const row = (value, iconName, label) =>
    label && h('button.action-row', { value }, icon(iconName), h('span', {}, h('b', {}, label)));
  const { camera, gallery, files } = photoSources();
  // Only one way in: open it straight away
  if (!camera && !files && !canReadClipboardImages()) return pick('gallery');
  const body = h(
    'div.action-list',
    {},
    row('camera', 'camera', camera),
    row('gallery', 'image', gallery),
    row('files', 'folder', files),
    canReadClipboardImages() && row('paste', 'paste', 'Incolla'),
  );
  const choice = await openDialog({ title: 'Aggiungi foto o PDF', body, ok: null });
  if (choice && choice !== 'cancel') pick(choice);
}

/**
 * Wires the buttons (`data-act`) and the file inputs. `hasRoom()` says whether
 * the document can take more (and tells the user if not); `onFiles(files,
 * origin)` receives what was picked.
 */
export function initPhotoPicker(options) {
  ({ hasRoom, onFiles } = options);
  const button = (act) => $(`[data-act="${act}"]`);
  const { camera, gallery, files } = photoSources();
  // Chrome on Android opens its photo picker only for images: PDFs go through "File"
  if (!isAndroid() || isFirefoxAndroid()) inputs.gallery.accept = 'image/*,application/pdf';
  show(button('camera'), Boolean(camera));
  button('gallery').classList.toggle('primary', !camera);
  $('span', button('gallery')).textContent = gallery;
  show(button('files'), Boolean(files));
  // Pasting a copied image is a desktop path: on phones it crowded the actions
  // and the clipboard rarely holds an image (the sheet still offers it).
  show(button('paste'), canReadClipboardImages() && !matchMedia('(pointer: coarse)').matches);

  document.addEventListener('click', (e) => {
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (act) pick(act);
  });
  for (const [origin, input] of Object.entries(inputs)) {
    input.addEventListener('change', () => onFiles(input.files, origin));
  }
}
