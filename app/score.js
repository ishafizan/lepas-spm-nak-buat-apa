// The UPU score ("markah merit") worked out from SPM grades. No page code here.
//
// Method and subject groups: the ministry's own SPM merit calculator,
// https://online.mohe.gov.my/epanduan/kalkulatorMerit/spm, and its circular for 2026/2027. Checked 2026-12-31.
//   academic = (four main subjects / 72 x 40 + package / 36 x 30 + two best others / 36 x 10) / 80 x 90
//   score    = academic + co-curricular mark, 0 to 10, given by the school
//   package  = the best two electives of the stream. STEM C counts one, out of 18.

export const VALUE = { "A+": 18, A: 16, "A-": 14, "B+": 12, B: 10, "C+": 8, C: 6, D: 4, E: 2, G: 0 };
const MAIN = ["bahasa-melayu", "bahasa-inggeris", "matematik", "sejarah"];

export const PURE = ["fizik", "kimia", "biologi", "matematik-tambahan"];
export const APPLIED = ["asas-kelestarian", "grafik-komunikasi-teknikal", "lukisan-kejuruteraan", "pertanian", "reka-cipta",
  "sains-komputer", "sains-rumah-tangga", "sains-sukan", "sains-tambahan", "pengajian-kejuruteraan-awam",
  "pengajian-kejuruteraan-elektrik-dan-elektronik", "pengajian-kejuruteraan-mekanikal"];
export const VOCATIONAL = ["akuakultur-dan-haiwan-rekreasi", "asuhan-dan-pendidikan-awal-kanak-kanak",
  "gerontologi-asas-dan-perkhidmatan-geriatrik", "hiasan-dalaman", "katering-dan-penyajian", "kerja-paip-domestik",
  "kimpalan-arka-dan-gas", "landskap-dan-nurseri", "menservis-automobil", "menservis-motosikal",
  "menservis-peralatan-elektrik-domestik", "menservis-peralatan-penyejukan-dan-penyamanan-udara", "pembinaan-domestik",
  "pembuatan-perabot", "pemprosesan-makanan", "pendawaian-domestik", "penjagaan-muka-dan-penggayaan-rambut",
  "produksi-multimedia", "produksi-reka-tanda", "reka-bentuk-grafik-digital", "rekaan-dan-jahitan-pakaian", "tanaman-makanan"];
export const ARTS = ["bahasa-arab", "bahasa-arab-tinggi", "bahasa-cina", "bahasa-iban", "bahasa-kadazandusun", "bahasa-semai", "bahasa-tamil",
  "al-adab-wa-al-balaghah", "al-lughah-al-arabiah-al-muasirah", "al-syariah", "hifz-al-quran", "maharat-al-quran",
  "manahij-al-ulum-al-islamiah", "pendidikan-al-quran-dan-al-sunnah", "pendidikan-syariah-islamiah", "tasawwur-islam",
  "turath-al-quran-dan-al-sunnah", "turath-bahasa-arab", "turath-dirasat-islamiah", "usul-al-din",
  "alat-muzik-utama", "apresiasi-tari", "aural-dan-teori-muzik", "ekonomi", "geografi", "kesusasteraan-cina",
  "kesusasteraan-inggeris", "kesusasteraan-melayu-komunikatif", "kesusasteraan-tamil", "koreografi-tari", "lakonan", "lukisan",
  "multimedia-kreatif", "muzik-komputer", "pendidikan-muzik", "pendidikan-seni-visual", "pengajian-keusahawanan",
  "penulisan-skrip", "perniagaan", "prinsip-perakaunan", "produksi-seni-persembahan", "reka-bentuk-grafik",
  "reka-bentuk-industri", "reka-bentuk-kraf", "sejarah-dan-pengurusan-seni", "seni-halus-2d", "seni-halus-3d", "sinografi", "tarian"];
const OTHERS = [...PURE, ...APPLIED, ...VOCATIONAL, ...ARTS, "pendidikan-islam", "pendidikan-moral", "sains"];

// STEM A, B, C or arts, from the subjects taken (circular, 5.3).
export function streamOf(taken) {
  const n = (list) => taken.filter((s) => list.includes(s)).length;
  if (n(PURE) === 4) return "STEMA";
  if (n(PURE) === 3 && taken.includes("matematik-tambahan")) return "STEMB";
  return n(APPLIED) >= 2 || n(VOCATIONAL) ? "STEMC" : "KSI";
}
const PACKAGE = { STEMA: PURE, STEMB: [...PURE, ...APPLIED], STEMC: [...APPLIED, ...VOCATIONAL], KSI: ARTS };

// { low, high, stream }: with no co-curricular mark, and with the full 10.
// null if a main subject is missing, or if no elective counts for the student's stream.
export function upuScore(grades) {
  const taken = Object.keys(grades);
  if (!MAIN.every((s) => s in grades)) return null;
  const stream = streamOf(taken), places = stream === "STEMC" ? 1 : 2;
  const best = (list, n) => taken.filter((s) => list.includes(s)).sort((a, b) => VALUE[grades[b]] - VALUE[grades[a]]).slice(0, n);
  const sum = (subjects) => subjects.reduce((n, s) => n + VALUE[grades[s]], 0);
  const chosen = best(PACKAGE[stream], places);
  if (!chosen.length) return null;
  const others = best(OTHERS.filter((s) => !chosen.includes(s)), 2);
  const low = (((sum(MAIN) / 72) * 40 + (sum(chosen) / (18 * places)) * 30 + (sum(others) / 36) * 10) / 80) * 90;
  return { low, high: low + 10, stream };
}

// Against a programme's average: "above" even with no co-curricular mark, "below" even with full marks, else "near".
export function compare(score, average) {
  if (!score || average === null) return "";
  return score.low >= average ? "above" : score.high < average ? "below" : "near";
}
