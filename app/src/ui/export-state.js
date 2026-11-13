// Explicit detail subject wins over all global defaults. Resolve synchronously,
// before any async render/encode, so changing selection cannot retarget a job.
export function exportSubject({ viewed = null, selected, kept, byId, litter }) {
  return viewed || [...selected].map((id) => byId.get(id)).find(Boolean) || kept[0] || litter[0] || null;
}

export function mediaFilename(ind, extension) {
  const label = String(ind.name || ind.id || 'sett').normalize('NFKC')
    .replace(/[^a-zA-Z0-9_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 64) || 'sett';
  return `tartanism-${label}.${extension}`;
}

export function mediaSuccess(label, outcome) {
  if (outcome?.destination === 'download') return `${label} download started`;
  if (outcome?.shared === false) return `${label} saved to Photos. Sharing was not completed.`;
  return `${label} saved to Photos`;
}

export function createExportGate(onChange = () => {}) {
  let active = null;
  return {
    get active() { return active; },
    async run(kind, subject, task) {
      if (active || !subject) return false;
      active = { kind, subject };
      onChange(active);
      try { await task(subject); return true; }
      finally { active = null; onChange(null); }
    },
  };
}
