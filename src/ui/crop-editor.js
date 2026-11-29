// Crop step: scanic's corner editor (drag the corners, magnifier, keyboard:
// Tab picks a corner, arrows move it, Shift for big steps, Enter confirms).

import { createCornerEditor } from 'scanic';
import { scaleCanvas } from '../imaging/canvas.js';
import { fromCornerPoints, frameCorners, isConvexQuad, toCornerPoints } from '../imaging/corners.js';

// Screen readers: the editor's own labels are in English
const LABELS = {
  topLeft: 'Angolo in alto a sinistra',
  topRight: 'Angolo in alto a destra',
  bottomRight: 'Angolo in basso a destra',
  bottomLeft: 'Angolo in basso a sinistra',
};

export class CropEditor {
  #host;
  #onConfirm;
  #editor = null;
  #src = null;
  #kx = 1; // photo px per editor px (each side is rounded on its own)
  #ky = 1;

  constructor(host, { onConfirm }) {
    this.#host = host;
    this.#onConfirm = onConfirm;
  }

  /** Shows `src` with `corners`; the editor is bound to one image, so it is rebuilt. */
  setImage(src, corners) {
    this.#editor?.destroy();
    // The editor copies the image and redraws it whole on every move: a
    // screen-sized copy keeps dragging fluid on 12 MP photos
    const side = Math.max(innerWidth, innerHeight) * Math.min(devicePixelRatio || 1, 2);
    const image = scaleCanvas(src, side);
    this.#src = src;
    this.#kx = src.width / image.width;
    this.#ky = src.height / image.height;
    this.#editor = createCornerEditor({
      container: this.#host,
      image,
      corners: this.#toEditor(this.#usable(corners)),
      toolbar: { enabled: false }, // the scanner has its own buttons
      magnifier: { size: 130, zoom: 3, margin: 28 },
      onConfirm: () => this.#onConfirm(),
    });
    for (const b of this.#host.querySelectorAll('.scanic-handle'))
      b.setAttribute('aria-label', LABELS[b.dataset.corner]);
  }

  get corners() {
    return fromCornerPoints(this.#editor.getCorners()).map((p) => ({ x: p.x * this.#kx, y: p.y * this.#ky }));
  }

  set corners(c) {
    this.#editor.setCorners(this.#toEditor(this.#usable(c)));
  }

  /** The editor refuses non-convex quads (keeping the old corners): the whole photo instead. */
  #usable(corners) {
    return isConvexQuad(corners) ? corners : frameCorners(this.#src.width, this.#src.height);
  }

  #toEditor(corners) {
    return toCornerPoints(corners.map((p) => ({ x: p.x / this.#kx, y: p.y / this.#ky })));
  }
}
