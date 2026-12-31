#!/usr/bin/env python3
"""Save raw copies of the official course guide for SPM leavers (e-Panduan UPUOnline).

It saves pages exactly as published and changes nothing. No AI is used.
It needs Python 3.10 or newer, and no extra packages.

    python3 scripts/fetch_epanduan.py --trial     # 6 requests, to check that it works
    python3 scripts/fetch_epanduan.py             # everything, for categories A and B

If it stops, run the same command again: it carries on from where it stopped.

Saved in data/raw/<date>/, which is never pushed:
    run.json                   counts, checks and problems
    <category>/list/*.html.gz  programme lists (level, campus, merit, career text)
    <category>/syarat/*.html   entry rules, one file per programme code

How the site behaves (seen on 30 December 2026):
  - A = SPM this year. B = SPM from an earlier year.
  - Unfiltered paging repeats some programmes and misses others, so this reads one
    institution at a time.
  - A filter stays on for the whole visit, and sending one always leads back to
    category A. So the filter is sent first, then the wanted category is opened.
  - List pages need jenprog=spm. A new visit without it gets a blank page.
  - An unknown code gives an empty page, not an error.
"""
import argparse
import datetime as dt
import gzip
import http.cookiejar
import json
import math
import re
import ssl
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

BASE = "https://online.mohe.gov.my/epanduan/ProgramPengajian"
RAW = Path(__file__).resolve().parents[1] / "data" / "raw"
AGENT = "lepas-spm-nak-buat-apa (+https://github.com/ishafizan/lepas-spm-nak-buat-apa)"
PER_PAGE = 10
RETRY_WAITS = (5, 20, 60)


class Stop(Exception):
    """A problem that should end the run with a plain message."""


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


def list_path(category, page=1):
    return f"kategoriCalon/{category}?jenprog=spm&page={page}"


class Site:
    """One polite visit: one request at a time, with a pause between them."""

    def __init__(self, base=BASE, delay=1.0, retry_waits=RETRY_WAITS):
        self.base, self.delay, self.retry_waits = base.rstrip("/"), delay, retry_waits
        self.requests, self.token, self.last = 0, None, 0.0
        cookies = urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar())
        secure = urllib.request.HTTPSHandler(context=ssl.create_default_context())
        self.follow = urllib.request.build_opener(cookies, secure)
        self.stay = urllib.request.build_opener(cookies, secure, NoRedirect)

    def _send(self, path, form=None):
        data = urllib.parse.urlencode(form).encode() if form is not None else None
        opener = self.stay if data else self.follow
        for wait in (*self.retry_waits, None):
            time.sleep(max(0.0, self.last + self.delay - time.monotonic()))
            request = urllib.request.Request(
                f"{self.base}/{path}", data=data,
                headers={"User-Agent": AGENT, "Accept-Encoding": "gzip"})
            self.requests += 1
            try:
                with opener.open(request, timeout=60) as reply:
                    body = reply.read()
                    if reply.headers.get("Content-Encoding") == "gzip":
                        body = gzip.decompress(body)
                    return reply.status, body.decode("utf-8", "replace")
            except urllib.error.HTTPError as error:
                if data and error.code in (301, 302, 303):
                    return error.code, ""
                if error.code == 419:
                    return 419, ""
                if error.code != 429 and error.code < 500:
                    raise Stop(f"The site answered {error.code} for {path}. "
                               "Stopping, not working around it.") from error
                problem = f"error {error.code}"
            except (OSError, EOFError) as error:
                if isinstance(getattr(error, "reason", error), ssl.SSLCertVerificationError):
                    raise Stop("Python could not check the site's certificate. On a Mac, open "
                               "Applications > Python 3.x > Install Certificates.command, "
                               "then run this again.") from error
                problem = str(getattr(error, "reason", error))
            finally:
                self.last = time.monotonic()
            if wait is None:
                raise Stop(f"No good answer for {path} after {len(self.retry_waits) + 1} "
                           f"tries ({problem}). Run the same command later to carry on.")
            print(f"    {problem}, trying again in {wait} s")
            time.sleep(wait)

    def get(self, path):
        status, html = self._send(path)
        if status != 200:
            raise Stop(f"The site answered {status} for {path}.")
        found = re.search(r'name="_token"\s+value="([^"]+)"', html)
        if found:
            self.token = found.group(1)
        return html

    def set_filter(self, institution=None, level=None):
        """Set or clear the filter for this visit."""
        for _ in range(2):
            if not self.token:
                self.get(list_path("A"))
            form = [("_token", self.token), ("fuzzySearch", "")]
            if institution:
                form.append(("carianIPTA[]", institution))
            if level is not None:
                form.append(("peringkatPengajian[]", level))
            form += [("meritProgramMin", "0.00"), ("meritProgramMax", "100.00"),
                     ("searching" if institution or level is not None else "clearFiltering", "")]
            status, _ = self._send("kategoriCalon/A", form)
            if status != 419:
                return
            self.token = None  # the visit expired, so start a new one
        raise Stop("The site would not accept the filter form.")


def read_list(html):
    """Total shown, programme codes and category of one list page."""
    text = re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", html))
    total = re.search(r"Paparan .{1,40}?daripada ([\d,]+) carian", text)
    if not html.strip():
        raise Stop("The site sent a blank list page.")
    if not total:
        raise Stop("A list page has no total. The site's layout may have changed.")
    return {
        "total": int(total.group(1).replace(",", "")),
        "codes": re.findall(r'id="maklumatProgram__([A-Z0-9]+)"', html),
        "categories": set(re.findall(r"/modalSyarat/(\w+)/", html)),
    }


def read_options(html, name):
    """Values of a group of tick boxes, such as the institutions."""
    boxes = re.findall(r"<input[^>]*>", html)
    values = [re.search(r'value="([^"]*)"', b) for b in boxes if f'name="{name}[]"' in b]
    return list(dict.fromkeys(v.group(1) for v in values if v))


def save(path, text, zipped=False):
    path.parent.mkdir(parents=True, exist_ok=True)
    part = path.with_name(path.name + ".part")
    part.write_bytes(gzip.compress(text.encode()) if zipped else text.encode())
    part.replace(path)


def read_filtered(site, category, folder, full, institution, level=None, tag=""):
    """All list pages for one filter. Returns the total shown and the codes found.

    `full` is the unfiltered total. Seeing it again means the filter was ignored."""
    site.set_filter(institution, level)
    codes, total, page = set(), None, 1
    while total is None or page <= math.ceil(total / PER_PAGE):
        html = site.get(list_path(category, page))
        got = read_list(html)
        if total is not None and got["total"] != total:
            raise Stop(f"The total for {institution} changed from {total} to {got['total']} "
                       "part way. Run the same command again.")
        total = got["total"]
        if got["codes"] and got["categories"] != {category}:
            raise Stop(f"Asked for category {category}, but the page shows {got['categories']}.")
        if total >= full:
            raise Stop(f"The filter for {institution} did not work.")
        codes.update(got["codes"])
        name = f"{institution}{'' if level is None else '_L' + level}{tag}_p{page:02d}.html.gz"
        save(folder / "list" / name, html, zipped=True)
        page += 1
    return total, codes


def read_category(site, category, folder, state, keep):
    """Find every programme code in a category, then check the count two ways."""
    site.set_filter()
    first = site.get(list_path(category))
    total = read_list(first)["total"]
    if state.get("total") not in (None, total):
        raise Stop(f"Category {category} showed {state['total']} earlier and {total} now. "
                   "The guide has changed: start again with --new.")
    state["total"] = total
    levels = read_options(first, "peringkatPengajian")
    done = state.setdefault("institutions", {})
    print(f"Category {category}: the guide shows {total} programmes")

    for institution in read_options(first, "carianIPTA"):
        if institution in done:
            continue
        shown, codes = read_filtered(site, category, folder, total, institution)
        if len(codes) < shown:  # paging repeated some, so split by level
            for level in levels:
                codes |= read_filtered(site, category, folder, total, institution, level)[1]
        for again in range(2, 4):
            if len(codes) >= shown:
                break
            codes |= read_filtered(site, category, folder, total, institution, tag=f"_try{again}")[1]
        done[institution] = {"shown": shown, "codes": sorted(codes)}
        keep()
        print(f"  {institution}: {len(codes)} of {shown}")

    if "levels" not in state:
        counts = {}
        for level in levels:
            site.set_filter(level=level)
            counts[level] = read_list(site.get(list_path(category)))["total"]
        state["levels"] = counts
        keep()
    return sorted({code for item in done.values() for code in item["codes"]})


def read_rules(site, category, folder, codes):
    """Save the entry rules of each code. Returns codes whose page was empty."""
    empty = []
    for number, code in enumerate(codes, 1):
        path = folder / "syarat" / f"{code}.html"
        if not path.exists():
            html = site.get(f"modalSyarat/{category}/{code}")
            if "<li" in html:
                save(path, html)
            else:
                empty.append(code)
        if number % 50 == 0 or number == len(codes):
            print(f"  entry rules: {number} of {len(codes)}")
    return empty


def check(category, state, codes, empty):
    problems = []
    for name, item in state["institutions"].items():
        if len(item["codes"]) != item["shown"]:
            problems.append(f"{category}: {name} shows {item['shown']}, found {len(item['codes'])}")
    if len(codes) != state["total"]:
        problems.append(f"{category}: the guide shows {state['total']}, found {len(codes)}")
    if sum(state["levels"].values()) != state["total"]:
        problems.append(f"{category}: the levels add up to {sum(state['levels'].values())}, "
                        f"not {state['total']}")
    if empty:
        problems.append(f"{category}: no entry rules for {', '.join(empty)}")
    return problems


def pick_folder(raw, new, today):
    """Carry on with an unfinished run, or start a new one."""
    old = sorted(raw.glob("20*/run.json"))
    if old and not new and not json.loads(old[-1].read_text()).get("finished"):
        return old[-1].parent
    folder, number = raw / today, 2
    while folder.exists():
        folder, number = raw / f"{today}_{number}", number + 1
    return folder


def trial(site, raw):
    folder = raw / "trial"
    html = site.get(list_path("A"))
    total = read_list(html)["total"]
    site.set_filter("UE")  # UiTM
    in_a = read_list(site.get(list_path("A")))
    in_b = read_list(site.get(list_path("B")))
    if not 0 < in_a["total"] < total or in_a["categories"] != {"A"} or in_b["categories"] != {"B"}:
        raise Stop("The filter did not work. Send Claude this message.")
    code = read_list(html)["codes"][0]
    rules = site.get(f"modalSyarat/A/{code}")
    if "<li" not in rules:
        raise Stop(f"No entry rules came back for {code}. Send Claude this message.")
    save(folder / "list.html.gz", html, zipped=True)
    save(folder / f"{code}.html", rules)
    site.set_filter()
    print(f"Trial worked: {total} programmes in category A, the filter works, and the "
          f"entry rules for {code} were saved.\nNow run it without --trial.")


def run(site, raw, categories, session, new=False):
    folder = pick_folder(raw, new, dt.date.today().isoformat())
    log = folder / "run.json"
    state = json.loads(log.read_text()) if log.exists() else {
        "source": site.base, "session": session, "requests": 0,
        "started": dt.datetime.now().astimezone().isoformat(timespec="seconds"),
        "finished": None, "categories": {}}
    print(f"Saving to {folder}")
    before = state["requests"]

    def keep():
        state["requests"] = before + site.requests
        save(log, json.dumps(state, indent=1))

    problems = []
    try:
        for category in categories:
            part = state["categories"].setdefault(category, {})
            codes = read_category(site, category, folder / category, part, keep)
            empty = read_rules(site, category, folder / category, codes)
            problems += check(category, part, codes, empty)
        state["finished"] = dt.datetime.now().astimezone().isoformat(timespec="seconds")
    finally:
        state["problems"] = problems
        # Same fields as socioIQ's token count. This script calls no AI model, so both are 0.
        state["ai_usage"] = {"prompt_tokens": 0, "output_tokens": 0}
        keep()

    for category in categories:
        part = state["categories"][category]
        print(f"Category {category}: {part['total']} shown, "
              f"{len({c for i in part['institutions'].values() for c in i['codes']})} found")
    print("All checks passed." if not problems else "Problems:\n  " + "\n  ".join(problems))
    return problems


def main(argv=None):
    parser = argparse.ArgumentParser(description="Save raw copies of the official SPM course guide.")
    parser.add_argument("--trial", action="store_true", help="try a few pages only")
    parser.add_argument("--new", action="store_true", help="start again, not carry on")
    parser.add_argument("--categories", default="AB", help="A, B or AB (default: AB)")
    parser.add_argument("--session", default="2026/2027", help="academic session of the guide")
    args = parser.parse_args(argv)
    categories = list(dict.fromkeys(args.categories.upper()))
    if not categories or set(categories) - {"A", "B"}:
        parser.error("--categories must be A, B or AB")
    try:
        if args.trial:
            trial(Site(), RAW)
            return 0
        return 1 if run(Site(), RAW, categories, args.session, args.new) else 0
    except Stop as stop:
        print(f"\nStopped: {stop}")
        return 1
    except KeyboardInterrupt:
        print("\nStopped by you. Run the same command again to carry on.")
        return 1


if __name__ == "__main__":
    sys.exit(main())
