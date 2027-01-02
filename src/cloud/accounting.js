import { updateWorkbook } from './graph.js';
import { addExpense } from './workbook.js';

export function recordExpense(job) {
  if (!job.archive?.driveId || !job.archive.itemId) throw new Error('Archivio originale non disponibile.');
  return updateWorkbook(job.archive, job.year, (bytes) => addExpense(bytes, job));
}
