"""Tests for scripts/fetch_epanduan.py, run against a small copy of how the site behaves.

    python3 -m unittest discover tests
"""
import contextlib
import gzip
import io
import json
import sys
import tempfile
import threading
import unittest
import urllib.parse
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import fetch_epanduan as fe  # noqa: E402

LEVELS = ["0", "3", "4", "5"]
RULES = "<ol><li>Mendapat sekurang-kurangnya Gred <b>C</b> dalam mata pelajaran <b>Matematik.</b></li></ol>"


def programmes():
    made = [(f"UE4{n:03d}", "4" if n % 2 else "3") for n in range(25)]
    made += [(f"FB3{n:03d}", "3") for n in range(12)] + [("UY0001", "0"), ("UY0002", "0")]
    return made


class Guide(BaseHTTPRequestHandler):
    """Filters last for the visit, sending one leads to A, and paging repeats items."""

    def log_message(self, *args):
        pass

    def answer(self, body, status=200, headers=()):
        data = gzip.compress(body.encode())
        self.send_response(status)
        for key, value in (("Content-Encoding", "gzip"), ("Content-Length", str(len(data))), *headers):
            self.send_header(key, value)
        self.end_headers()
        self.wfile.write(data)

    def do_POST(self):
        form = urllib.parse.parse_qs(self.rfile.read(int(self.headers["Content-Length"])).decode(),
                                     keep_blank_values=True)
        s = self.server
        if s.expire_once:
            s.expire_once = False
            return self.answer("", 419)
        if form["_token"] != ["tok"] or "visit=1" not in self.headers.get("Cookie", ""):
            return self.answer("", 419)
        s.filter = {} if "clearFiltering" in form else {
            "inst": form.get("carianIPTA[]", [None])[0], "level": form.get("peringkatPengajian[]", [None])[0]}
        self.answer("", 302, [("Location", "/kategoriCalon/A?jenprog=spm")])

    def do_GET(self):
        s = self.server
        s.seen.append(self.path)
        if s.block:
            return self.answer("no", 403)
        if s.fail_next:
            s.fail_next -= 1
            return self.answer("busy", 503)
        url = urllib.parse.urlparse(self.path)
        _, kind, category, *code = url.path.split("/")
        if kind == "modalSyarat":
            return self.answer("" if code[0] in s.no_rules else RULES)
        if "jenprog=spm" not in url.query:
            return self.answer("")
        page = int(urllib.parse.parse_qs(url.query).get("page", ["1"])[0])
        inst, level = s.filter.get("inst"), s.filter.get("level")
        rows = [c for c, l in programmes() if (not inst or c.startswith(inst)) and (not level or l == level)
                and not (category == "B" and c.startswith("UY"))]
        shown = rows[(page - 1) * 10:page * 10]
        if page == 2 and len(rows) > 20 and level is None:
            shown[0] = rows[0]  # repeats one programme and misses another
        shown = [c for c in shown if c != s.hidden]
        if s.ignore_filter:
            rows = programmes()
        boxes = "".join(f'<input type="checkbox" name="carianIPTA[]" value="{i}" id="x">' for i in ("UE", "FB", "UY", "OP"))
        boxes += "".join(f'<input type="checkbox" name="peringkatPengajian[]" value="{l}">' for l in LEVELS)
        cards = "".join(f'<a href="/modalSyarat/{category}/{c}">Syarat</a><div id="maklumatProgram__{c}"></div>' for c in shown)
        span = f"{page * 10 - 9} - {page * 10}" if rows else "-"
        self.answer(f'<input type="hidden" name="_token" value="tok" autocomplete="off">{boxes}'
                    f"<h5>Paparan {span} daripada {len(rows)} carian</h5>{cards}",
                    headers=[("Set-Cookie", "visit=1; path=/")])


class FetchTest(unittest.TestCase):
    def setUp(self):
        self.server = HTTPServer(("127.0.0.1", 0), Guide)
        for key, value in dict(filter={}, seen=[], fail_next=0, block=False, no_rules=set(),
                               hidden=None, ignore_filter=False, expire_once=False).items():
            setattr(self.server, key, value)
        threading.Thread(target=self.server.serve_forever, daemon=True).start()
        self.temp = tempfile.TemporaryDirectory()
        self.raw = Path(self.temp.name)

    def tearDown(self):
        self.server.shutdown()
        self.server.server_close()
        self.temp.cleanup()

    def site(self):
        return fe.Site(f"http://127.0.0.1:{self.server.server_port}", delay=0, retry_waits=(0, 0))

    def run_all(self, categories="AB", new=False):
        self.out = io.StringIO()
        with contextlib.redirect_stdout(self.out):
            return fe.run(self.site(), self.raw, list(categories), "2026/2027", new)

    def log(self):
        return json.loads(sorted(self.raw.glob("20*/run.json"))[-1].read_text())

    def test_finds_all_despite_repeats(self):
        self.assertEqual(self.run_all(), [])
        folder = next(self.raw.glob("20*"))
        self.assertEqual({p.stem for p in (folder / "A/syarat").iterdir()}, {c for c, _ in programmes()})
        self.assertEqual(len(list((folder / "B/syarat").iterdir())), 37)
        self.assertEqual(self.log()["categories"]["A"]["levels"], {"0": 2, "3": 25, "4": 12, "5": 0})
        self.assertTrue(self.log()["finished"])
        self.assertEqual((folder / "A/syarat/UY0001.html").read_text(), RULES)

    def test_reports_a_programme_that_stays_hidden(self):
        self.server.hidden = "UE4007"
        self.assertTrue(any("UE shows 25, found 24" in p for p in self.run_all("A")))

    def test_stops_if_the_filter_is_ignored(self):
        self.server.ignore_filter = True
        with self.assertRaises(fe.Stop):
            self.run_all("A")

    def test_reports_empty_rules(self):
        self.server.no_rules = {"UE4003"}
        self.assertEqual(self.run_all("A"), ["A: no entry rules for UE4003"])

    def test_retries_when_busy(self):
        self.server.fail_next = 2
        self.assertEqual(self.run_all("A"), [])

    def test_gives_up_when_busy_for_long(self):
        self.server.fail_next = 99
        with self.assertRaises(fe.Stop):
            self.run_all("A")

    def test_stops_at_once_when_refused(self):
        self.server.block = True
        with self.assertRaises(fe.Stop):
            self.run_all("A")
        self.assertEqual(len(self.server.seen), 1)

    def test_expired_visit(self):
        self.server.expire_once = True
        self.assertEqual(self.run_all("A"), [])

    def test_carries_on_after_a_stop(self):
        real, calls = fe.Site.get, []

        def breaks(site, path):
            calls.append(path)
            if len([c for c in calls if "modalSyarat" in c]) > 5:
                raise fe.Stop("cut off")
            return real(site, path)

        fe.Site.get = breaks
        try:
            with self.assertRaises(fe.Stop):
                self.run_all("A")
        finally:
            fe.Site.get = real
        self.assertIsNone(self.log()["finished"])
        self.server.seen.clear()
        self.assertEqual(self.run_all("A"), [])
        self.assertEqual(len([p for p in self.server.seen if "modalSyarat" in p]), 39 - 5)
        self.assertEqual(len(list(self.raw.glob("20*"))), 1)

    def test_a_finished_run_is_kept(self):
        self.run_all("A")
        self.run_all("A")
        self.assertEqual(len(list(self.raw.glob("20*"))), 2)

    def test_trial(self):
        with contextlib.redirect_stdout(io.StringIO()) as out:
            fe.trial(self.site(), self.raw)
        self.assertIn("Trial worked", out.getvalue())
        self.assertEqual(self.server.filter, {})


if __name__ == "__main__":
    unittest.main()
