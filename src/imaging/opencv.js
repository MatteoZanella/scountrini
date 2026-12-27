// Lazy loader for OpenCV.js (≈10 MB, served from /vendor and cached by the
// service worker).

const SRC = `${import.meta.env.BASE_URL}vendor/opencv.js`;
const START_TIMEOUT_MS = 60_000; // compiling the WebAssembly takes a while on old phones
let cvPromise = null;

async function startOpenCV() {
  const script = document.createElement('script');
  script.src = SRC;
  let timer;
  try {
    const timeout = new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error('OpenCV non si avvia: riprova')), START_TIMEOUT_MS);
    });
    const ready =
      window.cv ||
      new Promise((resolve, reject) => {
        script.onload = () => resolve(window.cv);
        script.onerror = () => reject(new Error('Impossibile caricare OpenCV: serve la rete al primo utilizzo'));
        document.head.append(script);
      });
    // The script leaves a promise of the module in window.cv; OpenCV's own
    // helpers (imread, imshow…) then expect the module itself there
    const cv = await Promise.race([ready, timeout]);
    if (!cv?.Mat) throw new Error('OpenCV non disponibile');
    window.cv = cv;
    return cv;
  } finally {
    clearTimeout(timer);
    script.remove();
  }
}

/** Resolves to the OpenCV module. After a failure, the next call tries again. */
export function loadOpenCV() {
  cvPromise ??= startOpenCV().catch((e) => {
    window.cv = undefined;
    cvPromise = null;
    throw e;
  });
  return cvPromise;
}

/** Runs `fn` and deletes every Mat registered through `track`, even on error. */
export function withMats(fn) {
  const mats = [];
  const track = (m) => (mats.push(m), m);
  try {
    return fn(track);
  } finally {
    for (const m of mats) {
      try {
        m.delete();
      } catch {
        /* already freed */
      }
    }
  }
}
