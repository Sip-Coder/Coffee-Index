"""Load monthly price observations from the ICO and World Bank publications."""

import calendar
from datetime import date, datetime
from html.parser import HTMLParser
from io import BytesIO
import math
from posixpath import basename
import re
import subprocess
from urllib.error import HTTPError
from urllib.parse import urljoin, urlsplit
from urllib.request import Request, urlopen

from openpyxl import load_workbook


ICO_SYMBOLS = ("ICOX", "CMLD", "OMLD", "BNAT", "ROBU", "NYKC", "LDRC")
ICO_COLUMNS = ("Composite", "Colombian", "Other", "Brazilian", "Robustas", "New York", "London")
ICO_HOSTS = {"ico.org", "www.ico.org"}
WORLD_BANK_COLUMNS = {"WBARA": "Coffee, Arabica", "WBROB": "Coffee, Robusta"}
WORLD_BANK_HOSTS = {"worldbank.org", "www.worldbank.org", "thedocs.worldbank.org"}
MONTHS = {name.lower(): month for month, name in enumerate(calendar.month_abbr) if name}
REPORT_FILENAME = re.compile(r"cmr-(0[1-9]|1[0-2])(\d{2})-e\.pdf", re.I)
MONTHLY_WORKBOOK_FILENAME = "cmo-historical-data-monthly.xlsx"
MISSING_VALUES = {"", "-", "–", "—", "..", "...", "…", "n/a", "na"}
MAX_DOWNLOAD = 32 * 1024 * 1024


class Links(HTMLParser):
    def __init__(self):
        super().__init__()
        self.hrefs = []

    def handle_starttag(self, tag, attrs):
        if tag == "a":
            href = dict(attrs).get("href")
            if href:
                self.hrefs.append(href)


def official_url(url, hosts):
    parts = urlsplit(url)
    return parts.scheme == "https" and parts.hostname in hosts and parts.username is None


def download(url, hosts):
    if not official_url(url, hosts):
        raise ValueError(f"Unexpected publisher URL: {url}")
    request = Request(url, headers={"User-Agent": "Coffee-Index/1.0 (github.com/Sip-Coder/Coffee-Index)"})
    with urlopen(request, timeout=30) as response:
        if not official_url(response.geturl(), hosts):
            raise ValueError(f"Unexpected publisher redirect: {response.geturl()}")
        payload = response.read(MAX_DOWNLOAD + 1)
    if len(payload) > MAX_DOWNLOAD:
        raise ValueError(f"Publisher response exceeds 32 MiB: {url}")
    return payload


def publisher_links(landing, hosts):
    page = download(landing, hosts).decode("utf-8", errors="replace")
    parser = Links()
    parser.feed(page)
    for href in parser.hrefs:
        url = urljoin(landing, href)
        parts = urlsplit(url)
        if parts.scheme == "http" and parts.hostname in ICO_HOSTS:
            url = parts._replace(scheme="https").geturl()
        if official_url(url, hosts):
            yield url


def report_month(url):
    match = REPORT_FILENAME.fullmatch(basename(urlsplit(url).path))
    return f"20{match[2]}-{match[1]}" if match else None


def ico_expected_url(month):
    year, number = map(int, month.split("-"))
    coffee_year = year if number >= 10 else year - 1
    return f"https://ico.org/documents/cy{coffee_year}-{(coffee_year + 1) % 100:02}/cmr-{number:02}{year % 100:02}-e.pdf"


def completed_months(start, end):
    year, month = map(int, start.split("-"))
    while True:
        year, month = (year + 1, 1) if month == 12 else (year, month + 1)
        candidate = f"{year:04}-{month:02}"
        if candidate >= end:
            return
        yield candidate


def parse_ico_report(text, expected_month):
    title = re.search(
        r"\bTable\s+1\s*:\s*ICO\s+daily\s+indicator\s+prices\s+and\s+futures\s+prices\s*"
        r"\(\s*US\s+cents\s*/\s*lb\s*\)",
        text,
        re.I,
    )
    if not title:
        raise ValueError("ICO Table 1 or its US cents/lb unit is missing")
    section = text[title.end():]
    averages = re.search(r"\bMonthly\s+averages\b", section, re.I)
    if not averages:
        raise ValueError("ICO Table 1 has no monthly averages section")
    headers = section[:averages.start()].splitlines()
    positions = []
    for column in ICO_COLUMNS:
        pattern = r"\b" + r"\s+".join(column.split()) + r"\b"
        matches = [match.start() for line in headers for match in re.finditer(pattern, line, re.I)]
        if len(matches) != 1:
            raise ValueError(f"ICO Table 1 is missing an unambiguous {column} header")
        positions.append(matches[0])
    if any(left >= right for left, right in zip(positions, positions[1:])):
        raise ValueError("ICO Table 1 column order has changed")
    rows = {}
    body = re.split(r"%\s*change|\bVolatility\b|\bTable\s+2\s*:", section[averages.end():], maxsplit=1, flags=re.I)[0]
    for line in body.splitlines():
        match = re.match(r"\s*([A-Za-z]{3,9})\s*[-–]\s*(\d{4}|\d{2})\s+(\S.*)", line)
        if not match or match[1][:3].lower() not in MONTHS:
            continue
        year = int(match[2]) + (2000 if len(match[2]) == 2 else 0)
        month = f"{year:04}-{MONTHS[match[1][:3].lower()]:02}"
        cells = match[3].split()
        if len(cells) != len(ICO_SYMBOLS) or month in rows:
            raise ValueError(f"ICO Table 1 has an ambiguous price row for {month}")
        prices = {}
        for symbol, cell in zip(ICO_SYMBOLS, cells):
            if cell.lower() in MISSING_VALUES:
                continue
            if not re.fullmatch(r"\d+(?:,\d{3})*(?:\.\d+)?", cell):
                raise ValueError(f"Invalid ICO {symbol} value for {month}")
            price = float(cell.replace(",", ""))
            if not 5 <= price <= 3000:
                raise ValueError(f"ICO {symbol} value out of range for {month}")
            prices[symbol] = price
        rows[month] = prices
    if not rows or max(rows) != expected_month or not rows[expected_month]:
        raise ValueError(f"ICO report does not contain its {expected_month} monthly price row")
    return rows


def read_ico_report(url, month):
    payload = download(url, ICO_HOSTS)
    if not payload.startswith(b"%PDF-"):
        raise ValueError(f"Publisher link is not a PDF: {url}")
    result = subprocess.run(
        ["pdftotext", "-layout", "-enc", "UTF-8", "-", "-"],
        input=payload, capture_output=True, check=True, timeout=30,
    )
    return parse_ico_report(result.stdout.decode("utf-8"), month)


def fetch_ico(sources, latest, as_of):
    for symbol in ICO_SYMBOLS:
        if (sources[symbol]["currency"], sources[symbol]["unit"]) != ("USD", "US cents per lb"):
            raise ValueError(f"Unexpected metadata unit for {symbol}")
    source = sources["ICOX"]
    published = {month: url for url in publisher_links(source["landing"], ICO_HOSTS) if (month := report_month(url))}
    rows = {symbol: {} for symbol in ICO_SYMBOLS}
    citations = {symbol: [] for symbol in ICO_SYMBOLS}
    ico_row_source = {}
    most_recent = max(latest[symbol] for symbol in ICO_SYMBOLS)
    verified = False
    for month in completed_months(min(latest[symbol] for symbol in ICO_SYMBOLS), as_of.strftime("%Y-%m")):
        url = published.get(month, ico_expected_url(month))
        try:
            report = read_ico_report(url, month)
        except HTTPError as error:
            if month in published or error.code not in {404, 410}:
                raise
            continue
        verified = True
        added_months = {symbol: [] for symbol in ICO_SYMBOLS}
        for observed, prices in sorted(report.items()):
            for symbol, price in prices.items():
                if observed <= latest[symbol] or observed in rows[symbol]:
                    continue
                rows[symbol][observed] = price
                added_months[symbol].append(observed)
                ico_row_source.setdefault(observed, basename(urlsplit(url).path))
        for symbol, months in added_months.items():
            if months:
                citations[symbol].append(f"{url} (rows {', '.join(months)})")
    if not verified:
        known = [url.split(maxsplit=1)[0] for url in source["urls"]]
        url = next((url for url in reversed(known) if report_month(url) == most_recent), ico_expected_url(most_recent))
        read_ico_report(published.get(most_recent, url), most_recent)
    return {"observations": rows, "urls": citations, "ico_row_source": ico_row_source}


def workbook_month(cell):
    if isinstance(cell, (date, datetime)):
        return cell.strftime("%Y-%m")
    if isinstance(cell, str):
        match = re.fullmatch(r"(\d{4})[Mm-](0[1-9]|1[0-2])", cell.strip())
        if match:
            return f"{match[1]}-{match[2]}"
    return None


def workbook_price(cell, symbol, month):
    if cell is None or isinstance(cell, str) and cell.strip().lower() in MISSING_VALUES:
        return None
    if isinstance(cell, bool) or not isinstance(cell, (int, float)) or not math.isfinite(cell) or not 0.05 <= cell <= 100:
        raise ValueError(f"Invalid World Bank {symbol} value for {month}")
    return cell


def parse_world_bank_workbook(payload, latest, as_of):
    workbook = load_workbook(BytesIO(payload), read_only=True, data_only=True)
    try:
        sheet = workbook["Monthly Prices"]
        headers = list(sheet.iter_rows(max_row=16, values_only=True))
        names = set(WORLD_BANK_COLUMNS.values())
        for heading_row, headings in enumerate(headers, start=1):
            stripped = [value.strip() if isinstance(value, str) else value for value in headings]
            if names.issubset(stripped):
                break
        else:
            raise ValueError("World Bank workbook is missing its monthly coffee columns")
        if any(stripped.count(name) != 1 for name in names):
            raise ValueError("World Bank monthly coffee columns are duplicated")
        columns = {symbol: stripped.index(name) for symbol, name in WORLD_BANK_COLUMNS.items()}
        units = headers[heading_row]
        for symbol, column in columns.items():
            unit = re.sub(r"[()\s]", "", str(units[column])).lower()
            if unit not in {"$/kg", "us$/kg", "usd/kg"}:
                raise ValueError(f"World Bank monthly coffee unit for {symbol} is not USD/kg")
        rows = {symbol: {} for symbol in columns}
        seen = set()
        for row in sheet.iter_rows(min_row=heading_row + 2, values_only=True):
            month = workbook_month(row[0])
            if not month or month >= as_of.strftime("%Y-%m") or month < min(latest.values()):
                continue
            if month in seen:
                raise ValueError(f"World Bank workbook has duplicate monthly rows for {month}")
            seen.add(month)
            for symbol, column in columns.items():
                price = workbook_price(row[column], symbol, month)
                if price is not None:
                    rows[symbol][month] = price
        for symbol in columns:
            if not rows[symbol] or max(rows[symbol]) < latest[symbol]:
                raise ValueError(f"World Bank workbook is behind the dates already stored for {symbol}")
        return {symbol: {month: price for month, price in prices.items() if month > latest[symbol]}
                for symbol, prices in rows.items()}
    finally:
        workbook.close()


def fetch_world_bank(sources, latest, as_of):
    for symbol in WORLD_BANK_COLUMNS:
        if (sources[symbol]["currency"], sources[symbol]["unit"]) != ("USD", "USD per kg"):
            raise ValueError(f"Unexpected metadata unit for {symbol}")
    links = publisher_links(sources["WBARA"]["landing"], WORLD_BANK_HOSTS)
    url = next((url for url in links if basename(urlsplit(url).path).lower() == MONTHLY_WORKBOOK_FILENAME), None)
    if not url:
        raise ValueError("World Bank publisher page did not link its historical monthly workbook")
    rows = parse_world_bank_workbook(
        download(url, WORLD_BANK_HOSTS), {symbol: latest[symbol] for symbol in WORLD_BANK_COLUMNS}, as_of
    )
    return {"observations": rows, "urls": {symbol: [url] for symbol, prices in rows.items() if prices}}
