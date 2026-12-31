// What the job data says about one field, in counts and examples. No page code here.
// It describes what AI tools could do in these jobs. It is not a forecast of jobs, vacancies or pay.

// jobs: [{ job, exposure }], each job counted once
export function outlook(jobs) {
  const each = [...new Map(jobs.map((j) => [j.job, j])).values()];
  const names = (...bands) => each.filter((j) => bands.includes(j.exposure)).map((j) => j.job);
  const high = names("High"), moderate = names("Moderate"), low = names("Not exposed", "Minimal");
  const total = each.length;
  const lean = low.length * 2 > total ? "low" : high.length * 2 > total ? "high" : "mixed";
  return { total, high, moderate, low, lean };
}

export const LEAN = {
  low: "So for most of them, AI tools could do only small parts of the work, or none.",
  high: "So for most of them, AI tools could already do much of the work.",
  mixed: "So it depends a lot on which job you choose in this field.",
};

// Fields by share of High jobs, highest first. mixes: { field: { total, bands } }
export const byHigh = (mixes) => Object.entries(mixes).filter(([, m]) => m)
  .map(([field, m]) => ({ field, high: m.bands.High ?? 0, total: m.total, share: (m.bands.High ?? 0) / m.total }))
  .sort((a, b) => b.share - a.share);
