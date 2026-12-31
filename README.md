# Lepas SPM, nak buat apa?
**After SPM, what next?** A free guide for students and parents in Malaysia: which courses your SPM results open, where they lead, what they cost, and how exposed those jobs are to AI.

**Open it: https://ishafizan.github.io/lepas-spm-nak-buat-apa/**

**Status: first version, still being checked.** Some fees and job matches are missing, and the site says where.

## What it will do
| View | What it answers |
|---|---|
| My results | Which programmes accept these grades? Real or trial results |
| Where it leads | Which degrees and jobs follow, and how exposed are they to AI? |
| Before university | Form 6, matriculation or A-levels? |
| Where to go | Which Form 6 schools and matriculation colleges are near me? A map and a list |
| Jobs outlook | What the AI exposure data says about the jobs in a field, and what to consider |
| Money | What do these programmes cost? Which scholarships, loans and aid fit these grades? |
| For parents | What the data shows, what it means, and what to consider |

English first, Malay later.

## Try it on your computer
```bash
python3 -m http.server 8000
```
Then open http://localhost:8000. Type SPM grades to see which programmes accept them, with example degrees and draft job matches for engineering and building. A second page lists every programme.

## What it will not do
- It does not predict or promise a place. Meeting the minimum is not an offer.
- It does not replace the official guide. Check every programme at https://upu.mohe.gov.my before applying.
- It does not keep your grades or answers. They stay in your browser. No account and no sign-up. If you use your location, the site works out the state on your device and does not send it anywhere.
- It does not promise money. Fitting a sponsor's grade rule is only the first step.

## Where AI exposure comes from
Job data comes from [ai-jobs](https://github.com/ishafizan/ai-jobs). The exposure scores are from the International Labour Organization (2025). The job list and study levels describe US jobs, so for Malaysia they are a stand-in. It measures what AI tools could do in a job, not whether the job will go, and it says nothing about one university's course.

## Where the UPU score comes from
The score (markah merit) follows the ministry's own [SPM merit calculator](https://online.mohe.gov.my/epanduan/kalkulatorMerit/spm) and its circular for 2026/2027. It gave the calculator's answer for all 50 made-up students tried (`tests/official_scores.json`). It is shown as a range, because the school's co-curricular mark is not known. See `app/score.js`.

## Where fees and places come from
Fees are read from each institution's own page or file, with the session and the date checked (`data/processed/fees.json`). A total marked "about" is worked out here: semester fees times the length in the guide. Programmes without a confirmed fee say so.

School points and phone numbers are from the Ministry of Education's school list of January 2020. State outlines are from the Department of Statistics Malaysia ([data-open](https://github.com/dosm-malaysia/data-open)), simplified. The map is drawn in the page, with no map service.

## Sources and licence
Code: MIT (see `LICENSE`). Third-party data stays under its owner's terms.

**Note on public information.** Programme names, codes and entry requirements come from the public e-Panduan UPUOnline of Malaysia's Ministry of Higher Education[^1]. This is an independent project. It is not affiliated with or endorsed by the ministry or any university.

[^1]: The information is reused in good faith for education, with a link to the official page. If you own any of it and want it corrected or removed, please open an issue in this repository and it will be taken down.
