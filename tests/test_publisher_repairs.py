"""Run with COFFEE_ARCHIVE_TEST=1 to also replay pinned public publisher files."""

from datetime import date
import hashlib
import os
from pathlib import Path
import sys
import unittest
from unittest.mock import patch
from urllib.error import HTTPError
from urllib.request import urlopen

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import fnc_cepea_bls as cepea
import ico_world_bank as ico


LANDING = "https://ico.org/resources/coffee-market-report-statistics-section/"
# The April entry in the archived ICO landing-page link inventory.
HTTP_REPORT = "http://www.ico.org/documents/cy2025-26/cmr-0426-e.pdf"
HTTPS_REPORT = HTTP_REPORT.replace("http:", "https:", 1)
APRIL_ANCHOR = f'<a href="{HTTP_REPORT}">Monthly Coffee Market Report – April 2026</a>'.encode()
APRIL = {"ICOX": 266.24, "CMLD": 334.56, "OMLD": 331.22, "BNAT": 313.76,
         "ROBU": 164.64, "NYKC": 284.63, "LDRC": 150.65}


def april_refresh():
    sources = {s: {"currency": "USD", "unit": "US cents per lb"} for s in ico.ICO_SYMBOLS}
    sources["ICOX"].update(landing=LANDING, urls=[ico.ico_expected_url("2026-03")])
    return ico.fetch_ico(sources, dict.fromkeys(ico.ICO_SYMBOLS, "2026-03"), date(2026, 5, 20))


class PublisherRepairs(unittest.TestCase):
    def test_ico_http_anchor_and_host_allowlist(self):
        page = APRIL_ANCHOR + b"""
          <a href="http://files.example/cmr-0426-e.pdf">Mirror</a>
          <a href="http://www.ico.org.example/cmr-0426-e.pdf">Foreign host</a>
          <a href="http://:pw@ico.org/cmr-0426-e.pdf">Credentials</a>
          <a href="/documents/cy2025-26/cmr-0326-e.pdf">Previous</a>"""
        with patch.object(ico, "download", return_value=page):
            self.assertEqual(list(ico.publisher_links(LANDING, ico.ICO_HOSTS)),
                             [HTTPS_REPORT, ico.ico_expected_url("2026-03")])

    def test_no_listed_pdf_uses_publisher_pattern(self):
        with patch.object(ico, "download", return_value=b"<a href='/'>Home</a>"), \
             patch.object(ico, "read_ico_report", return_value={"2026-04": APRIL}) as read:
            result = april_refresh()
        read.assert_called_once_with(ico.ico_expected_url("2026-04"), "2026-04")
        self.assertEqual(result["observations"]["ICOX"], {"2026-04": 266.24})

    def test_unpublished_month_verifies_last_release_without_advancing_dates(self):
        april = ico.ico_expected_url("2026-04")
        missing = HTTPError(april, 404, "Not Found", {}, None)
        with patch.object(ico, "download", return_value=b""), \
             patch.object(ico, "read_ico_report", side_effect=[missing, {"2026-03": {}}]) as read:
            result = april_refresh()
        self.assertEqual([call.args for call in read.call_args_list],
                         [(april, "2026-04"), (ico.ico_expected_url("2026-03"), "2026-03")])
        self.assertFalse(any(result["observations"].values()))

    def test_unreadable_pdf_remains_a_failure(self):
        with patch.object(ico, "download", side_effect=[APRIL_ANCHOR, b"<html>Unavailable</html>"]):
            with self.assertRaisesRegex(ValueError, "not a PDF"):
                april_refresh()

    def test_bls_contact_is_required_before_requesting_data(self):
        sources = {"USRT": {"name": cepea.BLS_SERIES, "unit": "USD per lb", "urls": ["https://download.bls.gov/file"]}}
        with patch.dict(os.environ, {"BLS_CONTACT_EMAIL": ""}), patch.object(cepea, "download") as download:
            with self.assertRaisesRegex(ValueError, "BLS_CONTACT_EMAIL"):
                cepea.fetch_bls(sources, {"USRT": "2026-10"}, date(2026, 12, 1))
        download.assert_not_called()

    def test_bls_contact_user_agent_and_reported_month(self):
        url = "https://download.bls.gov/pub/time.series/ap/ap.data.1.Food"
        sources = {"USRT": {"name": cepea.BLS_SERIES, "unit": "USD per lb", "urls": [url]}}
        payload = (
            " ".join(cepea.BLS_HEADER)
            + f"\n{cepea.BLS_SERIES}\t2026\tM09\t9.332"
            + f"\n{cepea.BLS_SERIES}\t2026\tM10\t9.249\n"
        ).encode()
        # A reserved example address exercises the format without making a network request.
        with patch.dict(os.environ, {"BLS_CONTACT_EMAIL": "coffee@example.test"}), \
             patch.object(cepea, "download", return_value=payload) as download:
            result = cepea.fetch_bls(sources, {"USRT": "2026-09"}, date(2026, 12, 1))
        download.assert_called_once_with(
            url, user_agent="Coffee-Index/1.0 (+https://github.com/Sip-Coder/Coffee-Index; coffee@example.test)"
        )
        self.assertEqual(result["observations"], {"USRT": {"2026-10": 9.249}})


@unittest.skipUnless(os.getenv("COFFEE_ARCHIVE_TEST") == "1", "set COFFEE_ARCHIVE_TEST=1 for public archives")
class ArchivedPublications(unittest.TestCase):
    def archived_bytes(self, url, digest):
        with urlopen(url, timeout=30) as response:
            data = response.read()
        self.assertEqual(hashlib.sha256(data).hexdigest(), digest)
        return data

    def test_ico_april_2026_pdf(self):
        pdf = self.archived_bytes(
            "https://raw.githubusercontent.com/joleyoon/coffee-market-rag/"
            "c885956c372efc7f6c7b0b82cae1a299dc817d76/data/raw/ico/specialized-reports/cmr-0426-e.pdf",
            "eb64d050f621a8cd2d5b302beea722cd1a29d2f4ef54e22ed6c72c075f877086",
        )
        pages = {LANDING: APRIL_ANCHOR, HTTPS_REPORT: pdf}
        with patch.object(ico, "download", side_effect=lambda url, hosts: pages[url]):
            result = april_refresh()
        self.assertEqual(result["observations"], {s: {"2026-04": price} for s, price in APRIL.items()})

    def test_cepea_legacy_workbooks(self):
        arabica = self.archived_bytes(
            "https://raw.githubusercontent.com/joaopaulocunhafaria/trabalho-fina-ciencia-dados/"
            "bf27aedc6d5457877a9b6ed8d2a80898ad1d2829/data/raw/cepea/cafe.xls",
            "e2bb3bcd0913b946536efdf16a633750c1a1d68d2c81c566a05b73105544f41f",
        )
        robusta = self.archived_bytes(
            "https://raw.githubusercontent.com/ricardo-silvas/dashboard-insumos/"
            "18428519de686060e215dce70628b82dcce2f66b/excel/serie_robusta.xls",
            "e5edcbfaa5175718ca5deb8ee9e43fecb43e172052a103a03f6f8f88b09a5b23",
        )
        brl, usd = cepea._read_cepea_daily(arabica)
        for series, october in [(brl, "1586.08"), (usd, "309.49")]:
            self.assertEqual((len(series), min(series), max(series)), (7520, date(1996, 9, 2), date(2026, 11, 12)))
            months, counts = cepea.cepea_monthly(series, date(2026, 12, 1))
            self.assertEqual((len(months), max(months), counts["2026-10"]), (362, "2026-10", 21))
            self.assertEqual(str(round(months["2026-10"], 2)), october)

        # Both releases cover March 2026 and contain trades in the following month.
        url = "https://cepea.org.br/br/indicador/series/cafe.aspx?id="
        sources = {"BRA-A": {"urls": [url + "23"]}, "BRA-R": {"urls": [url + "24"]}}
        payloads = {url + "23": arabica, url + "24": robusta}
        expected = {"BRA-A": 1913.8936, "BRA-AUSD": 365.8736, "BRA-R": 1021.9168, "BRA-RUSD": 195.3650}
        with patch.object(cepea, "download", side_effect=payloads.__getitem__):
            result = cepea.fetch_cepea(sources, dict.fromkeys(expected, "2026-02"), date(2026, 4, 2))
        for symbol, price in expected.items():
            self.assertEqual(result["cepea_trading_days"][symbol], {"2026-03": 22})
            self.assertEqual(set(result["observations"][symbol]), {"2026-03"})
            self.assertAlmostEqual(result["observations"][symbol]["2026-03"], price, places=4)


if __name__ == "__main__":
    unittest.main()
