"""Read the official FNC, CEPEA and BLS coffee releases."""

from collections import defaultdict
from datetime import date, datetime
from decimal import Decimal, InvalidOperation
from html.parser import HTMLParser
from io import BytesIO
import os
from pathlib import PurePosixPath
import re
from unicodedata import combining, normalize
from urllib.parse import unquote, urljoin, urlsplit, urlunsplit
from urllib.request import Request, urlopen

from openpyxl import load_workbook


SPANISH_MONTHS = (
    "enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto",
    "septiembre", "octubre", "noviembre", "diciembre",
)
MONTHS = {
    label: month for month, name in enumerate(SPANISH_MONTHS, start=1)
    for label in (name, name[:3])
}
MONTHS.update({"setiembre": 9, "sept": 9, "set": 9})
FNC_SHEETS = {"COL": "2. Precio Interno Mensual", "COLX": "3. Precio Ex_Dock Mensual"}
BLS_SERIES = "APU0000717311"
BLS_HEADER = ("series_id", "year", "period", "value", "footnote_codes")
MISSING = {"", "-", "--", "—", "…", "n/a", "nd", "n.d.", "#n/a"}
MAX_DOWNLOAD_BYTES = 32 * 1024 * 1024


def download(url, *, user_agent="Coffee-Index/1.0 monthly public data refresh"):
    if urlsplit(url).scheme != "https":
        raise ValueError("Publisher URL must use HTTPS")
    request = Request(url, headers={"User-Agent": user_agent})
    with urlopen(request, timeout=30) as response:
        content = response.read(MAX_DOWNLOAD_BYTES + 1)
    if len(content) > MAX_DOWNLOAD_BYTES:
        raise ValueError("Publisher response exceeded the download size limit")
    return content


def plain(value):
    if value is None:
        return ""
    return "".join(c for c in normalize("NFKD", str(value).strip().lower()) if not combining(c))


def decode_text(data):
    try:
        return data.decode("utf-8-sig")
    except UnicodeDecodeError:
        return data.decode("windows-1252")


def price(value, *, localized=False):
    if value is None or str(value).strip().lower() in MISSING:
        return None
    if isinstance(value, (bool, date)):
        raise ValueError(f"Invalid price cell: {value!r}")
    text = str(value).strip()
    if localized and isinstance(value, str):
        text = re.sub(r"^(?:US\$|R\$|COP|USD|\$)\s*", "", text, flags=re.I)
        text = "".join(text.split())
        if re.fullmatch(r"[+-]?\d{1,3}(?:\.\d{3})+(?:,\d+)?", text) or "," in text:
            text = text.replace(".", "").replace(",", ".")
    try:
        result = Decimal(text)
    except InvalidOperation as error:
        raise ValueError(f"Invalid price cell: {value!r}") from error
    if not result.is_finite() or result < 0:
        raise ValueError(f"Invalid price cell: {value!r}")
    return result


def store_observation(observations, key, value):
    if key in observations and observations[key] != value:
        raise ValueError(f"Conflicting publisher observations for {key}")
    observations[key] = value


def new_months(observations, latest, as_of):
    return {
        month: float(value) for month, value in sorted(observations.items())
        if (not latest or month > latest) and month < as_of.strftime("%Y-%m")
    }


def require_history(symbol, observations, latest):
    if not observations:
        raise ValueError(f"No published observations found for {symbol}")
    if latest and latest not in observations:
        raise ValueError(f"{symbol} release omitted its latest stored month {latest}")


class _Links(HTMLParser):
    def __init__(self):
        super().__init__()
        self.hrefs = []

    def handle_starttag(self, tag, attrs):
        if tag == "a" and (href := dict(attrs).get("href")):
            self.hrefs.append(href)


def find_fnc_workbook(html, landing):
    links = _Links()
    links.feed(html)
    candidates = []
    host = urlsplit(landing).hostname.removeprefix("www.")
    for href in links.hrefs:
        url = urljoin(landing, href)
        parsed = urlsplit(url)
        if parsed.scheme != "https" or not parsed.hostname or parsed.hostname.removeprefix("www.") != host:
            continue
        name = plain(unquote(PurePosixPath(parsed.path).name))
        if not name.endswith(".xlsx") or not re.search(r"precios[-_ ]+area[-_ ]+y[-_ ]+produccion", name):
            continue
        dated = re.search(r"([a-z]+)[-_ ]+(20\d{2})(?:[-_ ]+(\d+))?\.xlsx$", name)
        release = (int(dated[2]), MONTHS.get(dated[1], 0), int(dated[3] or 0)) if dated else (0, 0, 0)
        candidates.append((release, url))
    if not candidates:
        raise ValueError("FNC statistics page did not link to its prices, area and production workbook")
    return max(candidates)[1]


def _year(value):
    text = plain(value)
    return int(text[:4]) if re.fullmatch(r"(?:19|20)\d{2}(?:\.0+)?", text) else None


def _month(value, *, numeric=False):
    text = plain(value).rstrip(".")
    if text in MONTHS:
        return MONTHS[text]
    if numeric and re.fullmatch(r"(?:0?[1-9]|1[0-2])(?:\.0+)?", text):
        return int(text.split(".")[0])
    return None


def _month_date(value):
    if isinstance(value, date):
        return value.strftime("%Y-%m")
    text = plain(value)
    for pattern in ("%Y-%m", "%Y-%m-%d", "%Y/%m", "%d/%m/%Y", "%m/%Y"):
        try:
            return datetime.strptime(text, pattern).strftime("%Y-%m")
        except ValueError:
            continue
    if match := re.fullmatch(r"([a-z]+)\.?[ /-]+((?:19|20)\d{2})", text):
        if month := _month(match[1]):
            return f"{match[2]}-{month:02d}"
    return None


def _read_fnc_months(rows):
    observations = {}

    def add(month, raw):
        value = price(raw, localized=True)
        if value:
            store_observation(observations, month, value)

    for index, row in enumerate(rows):
        months = {column: month for column, cell in enumerate(row) if (month := _month(cell))}
        years = {column: year for column, cell in enumerate(row) if (year := _year(cell))}
        if len(months) >= 6:
            for entry in rows[index + 1:]:
                keys = [_year(cell) for column, cell in enumerate(entry) if column < min(months)]
                if year := next((value for value in keys if value), None):
                    for column, month in months.items():
                        add(f"{year}-{month:02d}", entry[column])
            if observations:
                return observations
        if len(years) >= 3:
            for entry in rows[index + 1:]:
                keys = [_month(cell, numeric=True) for column, cell in enumerate(entry) if column < min(years)]
                if month := next((value for value in keys if value), None):
                    for column, year in years.items():
                        add(f"{year}-{month:02d}", entry[column])
            if observations:
                return observations
        labels = [plain(cell) for cell in row]
        value_columns = [column for column, label in enumerate(labels) if re.match(
            r"^(?:precio|valor|promedio)(?:\s|$)|^(?:cop|pesos|centavos|\$|¢)", label,
        )]
        if len(value_columns) != 1:
            continue
        value_column = value_columns[0]
        if "ano" in labels and "mes" in labels:
            year_column, month_column = labels.index("ano"), labels.index("mes")
            year = None
            for entry in rows[index + 1:]:
                if entry[year_column] is not None:
                    year = _year(entry[year_column])
                month = _month(entry[month_column], numeric=True)
                if year and month:
                    add(f"{year}-{month:02d}", entry[value_column])
        else:
            date_column = next((labels.index(label) for label in ("fecha", "periodo", "mes") if label in labels), None)
            if date_column is not None:
                for entry in rows[index + 1:]:
                    if month := _month_date(entry[date_column]):
                        add(month, entry[value_column])
        if observations:
            return observations
    raise ValueError("FNC monthly price worksheet did not match a recognized date and price layout")


def fetch_fnc(sources, latest, as_of):
    landing = sources["COL"]["landing"]
    url = find_fnc_workbook(decode_text(download(landing)), landing)
    workbook = load_workbook(BytesIO(download(url)), data_only=True, read_only=True)
    results = {}
    try:
        for symbol, title in FNC_SHEETS.items():
            rows = list(workbook[title].values)
            observations = _read_fnc_months(rows)
            require_history(symbol, observations, latest.get(symbol))
            results[symbol] = new_months(observations, latest.get(symbol), as_of)
    finally:
        workbook.close()
    return {"observations": results, "urls": {symbol: [url] for symbol, values in results.items() if values}}


class _Tables(HTMLParser):
    def __init__(self):
        super().__init__()
        self.rows = []
        self.row = None
        self.cell = None

    def handle_starttag(self, tag, attrs):
        if tag == "tr":
            self.row = []
        if tag in {"td", "th"} and self.row is not None:
            self.cell = ""

    def handle_endtag(self, tag):
        if tag in {"td", "th"} and self.cell is not None:
            self.row.append(self.cell.strip())
            self.cell = None
        if tag == "tr" and self.row:
            self.rows.append(self.row)
            self.row = None

    def handle_data(self, data):
        if self.cell is not None:
            self.cell += data


def _cepea_tables(content):
    if content.startswith(b"PK\x03\x04"):
        workbook = load_workbook(BytesIO(content), data_only=True, read_only=True)
        try:
            return [list(sheet.values) for sheet in workbook.worksheets]
        finally:
            workbook.close()
    if content.startswith(b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1"):
        import xlrd

        # CEPEA's legacy XLS export can reuse an OLE sector in its allocation table.
        workbook = xlrd.open_workbook(file_contents=content, ignore_workbook_corruption=True)
        return [
            [
                [xlrd.xldate_as_datetime(cell.value, workbook.datemode) if cell.ctype == xlrd.XL_CELL_DATE
                 else cell.value for cell in row]
                for row in sheet.get_rows()
            ] for sheet in workbook.sheets()
        ]
    parser = _Tables()
    parser.feed(decode_text(content))
    return [parser.rows]


def _trading_date(value):
    if isinstance(value, datetime):
        return value.date()
    if isinstance(value, date):
        return value
    for pattern in ("%d/%m/%Y", "%d/%m/%y", "%Y-%m-%d"):
        try:
            return datetime.strptime(str(value).strip(), pattern).date()
        except ValueError:
            continue
    return None


def _read_cepea_daily(content):
    for rows in _cepea_tables(content):
        for index, row in enumerate(rows):
            headers = [plain(cell) for cell in row]
            brl = next((i for i, label in enumerate(headers) if re.fullmatch(
                r"(?:a vista\s*|valor\s*)?(?:r\s*\$|brl)\s*\**", label,
            )), None)
            usd = next((i for i, label in enumerate(headers) if re.fullmatch(
                r"(?:a vista\s*|valor\s*)?(?:us\s*\$|u\s*\$|usd)\s*\**", label,
            )), None)
            if "data" not in headers or brl is None or usd is None:
                continue
            date_column = headers.index("data")
            daily = ({}, {})
            for entry in rows[index + 1:]:
                if len(entry) <= max(date_column, brl, usd) or not (day := _trading_date(entry[date_column])):
                    continue
                for currency_prices, column in zip(daily, (brl, usd)):
                    value = price(entry[column], localized=True)
                    if value:
                        store_observation(currency_prices, day, value)
            if all(daily):
                return daily
    raise ValueError("CEPEA release did not contain dated R$ and US$ price columns")


def cepea_monthly(daily, as_of):
    totals = defaultdict(list)
    last_day = max((day for day in daily if day <= as_of), default=None)
    if last_day is None:
        return {}, {}
    # A later publication confirms CEPEA has finished reporting the earlier month.
    # This avoids freezing a partial month when the last business day is still pending.
    last_month = last_day.strftime("%Y-%m")
    for day, value in daily.items():
        if (month := day.strftime("%Y-%m")) < last_month:
            totals[month].append(value)
    return (
        {month: sum(values) / len(values) for month, values in totals.items()},
        {month: len(values) for month, values in totals.items()},
    )


def fetch_cepea(sources, latest, as_of):
    results, urls, trading_days = {}, {}, {}
    for primary in ("BRA-A", "BRA-R"):
        url = sources[primary]["urls"][0].split()[0]
        parsed = urlsplit(url)
        if parsed.hostname == "www.cepea.org.br":
            url = urlunsplit(parsed._replace(netloc="cepea.org.br"))
        daily = _read_cepea_daily(download(url))
        for symbol, observations in zip((primary, f"{primary}USD"), daily):
            monthly, counts = cepea_monthly(observations, as_of)
            # The latest stored month may still be the latest publication in the source.
            published_months = {day.strftime("%Y-%m") for day in observations if day <= as_of}
            require_history(symbol, published_months, latest.get(symbol))
            results[symbol] = new_months(monthly, latest.get(symbol), as_of)
            if results[symbol]:
                urls[symbol] = [url]
                trading_days[symbol] = {month: counts[month] for month in results[symbol]}
    return {"observations": results, "urls": urls, "cepea_trading_days": trading_days}


def parse_bls_food(content):
    rows = iter(decode_text(content).splitlines())
    if tuple(next(rows, "").split()) != BLS_HEADER:
        raise ValueError("BLS AP file did not match the published layout")
    observations = {}
    for row in rows:
        if not row.lstrip().startswith(BLS_SERIES):
            continue
        fields = [field.strip() for field in row.split("\t")] if "\t" in row else row.split(maxsplit=4)
        if fields[0] != BLS_SERIES:
            continue
        if len(fields) < 3:
            raise ValueError("BLS USRT record has no year and period")
        _, year, period, *remainder = fields
        if period == "M13":
            continue
        if not re.fullmatch(r"(?:19|20)\d{2}", year) or not re.fullmatch(r"M(?:0[1-9]|1[0-2])", period):
            raise ValueError(f"Unexpected BLS USRT period {year} {period}")
        value = price(remainder[0] if remainder else None)
        if value is not None:
            if value <= 0:
                raise ValueError(f"BLS reported a non-positive coffee price for {year}-{period[1:]}")
            store_observation(observations, f"{year}-{period[1:]}", value)
    return observations


def fetch_bls(sources, latest, as_of):
    if BLS_SERIES not in sources["USRT"]["name"] or not sources["USRT"]["unit"].startswith("USD per lb"):
        raise ValueError("USRT metadata no longer identifies the BLS dollars-per-pound national series")
    contact = os.environ.get("BLS_CONTACT_EMAIL", "").strip()
    if not contact:
        raise ValueError("Set BLS_CONTACT_EMAIL to a monitored contact email for BLS requests")
    if not re.fullmatch(r"[^@\s]+@[^@\s]+", contact):
        raise ValueError("BLS_CONTACT_EMAIL must contain one contact email address")
    url = sources["USRT"]["urls"][0].split()[0]
    user_agent = f"Coffee-Index/1.0 (+https://github.com/Sip-Coder/Coffee-Index; {contact})"
    observations = parse_bls_food(download(url, user_agent=user_agent))
    require_history("USRT", observations, latest.get("USRT"))
    return {"observations": {"USRT": new_months(observations, latest.get("USRT"), as_of)}}
