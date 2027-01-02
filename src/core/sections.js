// Section (branca) lookups. Codes are stored and used for folders and file
// names; labels are what people read.

import { CONFIG } from '../config.js';

const byCode = new Map(CONFIG.sections.map((b) => [b.code, b]));

/** Official abbreviation for display, e.g. "RS" → "R/S". Unknown codes pass through. */
export const sectionLabel = (code) => byCode.get(code)?.label ?? code ?? '';

/** Options for the segmented section selector (visible label + spoken name). */
export const sectionOptions = () =>
  CONFIG.sections.map((b) => ({
    value: b.code,
    label: b.label,
    ariaLabel: b.name !== b.label ? `${b.label}, ${b.name}` : undefined,
  }));
