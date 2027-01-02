// A job is finished when its file is uploaded and, if the accounts are linked,
// its expense is recorded there too (`job.ledger`: { status, … }).

/** Status to show: the upload's, then the accounting's. */
export const jobStatus = (job) => (job.status === 'done' && job.ledger ? job.ledger.status : job.status);

export const isFinished = (job) => jobStatus(job) === 'done';

/** Only offer workbooks belonging to the currently selected archive. */
export function latestWorkbook(jobs, destination) {
  if (!destination?.driveId || !destination.itemId) return null;
  return (
    jobs
      .filter(
        (j) => j.ledger?.url && j.archive?.driveId === destination.driveId && j.archive.itemId === destination.itemId,
      )
      .sort((a, b) => b.year.localeCompare(a.year) || b.uploadedAt - a.uploadedAt)[0] ?? null
  );
}
