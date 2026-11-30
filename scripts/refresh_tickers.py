"""Append completed monthly observations from the official coffee price sources."""

import csv
import json
import logging
import math
import re
from datetime import date, datetime, timezone
from pathlib import Path

from fnc_cepea_bls import fetch_bls, fetch_cepea, fetch_fnc
from ico_world_bank import fetch_ico, fetch_world_bank

LOG = logging.getLogger("coffee-tickers")
MONTH = re.compile(r"[1-9][0-9]{3}-(0[1-9]|1[0-2])")

ICO = ("ICOX", "CMLD", "OMLD", "BNAT", "ROBU", "NYKC", "LDRC")
BRAZIL = ("BRA-A", "BRA-AUSD", "BRA-R", "BRA-RUSD")
CROSS_CHECKS = ("WBARA", "WBROB")
FETCHERS = (
    ("ICO", ICO, fetch_ico),
    ("FNC", ("COL", "COLX"), fetch_fnc),
    ("CEPEA/ESALQ", BRAZIL, fetch_cepea),
    ("BLS", ("USRT",), fetch_bls),
    ("World Bank Pink Sheet", CROSS_CHECKS, fetch_world_bank),
)
# Broad validation bounds in each publisher's original unit. A source change
# outside these bounds is flagged for review instead of clipping its prices.
UNITS = {
    **dict.fromkeys(ICO, ("USD", "US cents per lb", 1, 5_000)),
    "COL": ("COP", "Colombian pesos per 125 kg carga of dry parchment coffee", 1_000, 100_000_000),
    "COLX": ("USD", "US cents per lb (453.6 g) Excelso", 1, 5_000),
    "BRA-A": ("BRL", "BRL per 60 kg bag", 1, 100_000),
    "BRA-R": ("BRL", "BRL per 60 kg bag", 1, 100_000),
    "BRA-AUSD": ("USD", "USD per 60 kg bag", 1, 25_000),
    "BRA-RUSD": ("USD", "USD per 60 kg bag", 1, 25_000),
    "USRT": ("USD", "USD per lb (453.6 g)", 0.10, 100),
    **dict.fromkeys(CROSS_CHECKS, ("USD", "USD per kg", 0.05, 100)),
}


def months(first, last):
    year, month = map(int, first.split("-"))
    while (key := f"{year:04d}-{month:02d}") <= last:
        yield key
        year, month = (year + 1, 1) if month == 12 else (year, month + 1)


def write_json(path, obj):
    path.write_text(json.dumps(obj, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")


def verify_saved_series(directory, series, window):
    if set(series) != set(UNITS):
        raise ValueError("Stored series symbols differ from configured provider series")
    for symbol, rows in series.items():
        dates = [row["date"] for row in rows]
        if not dates or dates != sorted(set(dates)) or any(not MONTH.fullmatch(month) for month in dates):
            raise ValueError(f"{symbol}: existing observations have invalid dates or order")
        if dates[0] < window[0] or dates[-1] > window[1]:
            raise ValueError(f"{symbol}: existing observations are outside the recorded window")
        with (directory / "series" / f"{symbol}.csv").open(encoding="utf-8-sig", newline="") as file:
            csv_rows = [{"date": row["date"], "value": float(row["value"])} for row in csv.DictReader(file)]
        if csv_rows != rows:
            raise ValueError(f"{symbol}: existing CSV and JSON observations differ")


def verify_update(result, symbols, sources, latest, current_month):
    observations = result["observations"]
    if set(observations) != set(symbols):
        raise ValueError("Adapter did not return every expected series")
    if set(result.get("urls", {})) - set(symbols):
        raise ValueError("Adapter returned a URL for an unexpected series")
    for symbol, values in observations.items():
        currency, unit, low, high = UNITS[symbol]
        if symbol in sources and (sources[symbol]["currency"], sources[symbol]["unit"]) != (currency, unit):
            raise ValueError(f"{symbol}: unexpected source currency or unit")
        for month, price in values.items():
            if not MONTH.fullmatch(month) or not latest[symbol] < month < current_month:
                raise ValueError(f"{symbol}: invalid, historical, or incomplete month {month}")
            if type(price) not in (float, int) or not math.isfinite(price) or not low <= price <= high:
                raise ValueError(f"{symbol}: price outside the expected range in {unit} for {month}")
    for symbol, counts in result.get("cepea_trading_days", {}).items():
        if set(counts) != set(observations[symbol]) or any(type(n) is not int or not 1 <= n <= 31 for n in counts.values()):
            raise ValueError(f"{symbol}: daily coverage does not match the appended prices")
    if "ico_row_source" in result:
        expected = {month for values in observations.values() for month in values}
        if set(result["ico_row_source"]) != expected:
            raise ValueError("Missing ICO monthly report provenance")


def update_source(source, checked, status, error=None):
    source["last_checked"] = checked
    source["status"] = status
    if status == "stale":
        source["error"] = error
    else:
        source["retrieved"] = checked
        source.pop("error", None)


def refresh(directory: Path, as_of: date, fetchers=FETCHERS):
    series = json.loads((directory / "series.json").read_text(encoding="utf-8"))
    metadata = json.loads((directory / "sources.json").read_text(encoding="utf-8"))
    coverage = json.loads((directory / "coverage.json").read_text(encoding="utf-8"))
    sources = {source["symbol"]: source for source in metadata["series"]}
    if metadata["window"] != coverage["window"]:
        raise ValueError("Source metadata and coverage have different date ranges")
    verify_saved_series(directory, series, coverage["window"])
    latest = {symbol: rows[-1]["date"] for symbol, rows in series.items()}
    checked = as_of.isoformat()
    current_month = checked[:7]
    appended = {}

    for publisher, symbols, fetch in fetchers:
        try:
            result = fetch(sources, latest, as_of)
            verify_update(result, symbols, sources, latest, current_month)
        except Exception as error:
            message = " ".join(str(error).split())[:240] or type(error).__name__
            LOG.warning("STALE %s: %s. Keeping last observations for %s.", publisher, message, ", ".join(symbols))
            for symbol in symbols:
                if symbol in sources:
                    update_source(sources[symbol], checked, "stale", message)
            continue

        for symbol in symbols:
            source = sources.get(symbol)
            if source is not None:
                update_source(source, checked, "current")
                for url in result.get("urls", {}).get(symbol, []):
                    if url not in source["urls"]:
                        source["urls"].append(url)
            observations = result["observations"][symbol]
            if observations:
                appended[symbol] = [{"date": month, "value": value} for month, value in sorted(observations.items())]
            LOG.info("%s / %s: %d new month(s), latest %s", publisher, symbol, len(observations),
                     max(observations, default=latest[symbol]))

        coverage["ico_row_source"].update(result.get("ico_row_source", {}))
        for symbol, counts in result.get("cepea_trading_days", {}).items():
            coverage["cepea_trading_days"].setdefault(symbol, {}).update(counts)

    if appended:
        for symbol, rows in appended.items():
            series[symbol].extend(rows)
        start = coverage["window"][0]
        end = max(rows[-1]["date"] for rows in series.values())
        all_months = list(months(start, end))
        coverage["window"] = metadata["window"] = [start, end]
        coverage["expected_months"] = len(all_months)
        for symbol, rows in series.items():
            recorded = {row["date"] for row in rows}
            coverage["summary"][symbol] = {
                "first": rows[0]["date"],
                "last": rows[-1]["date"],
                "n": len(rows),
                "missing": [month for month in all_months if month not in recorded],
            }
        for symbol, rows in appended.items():
            path = directory / "series" / f"{symbol}.csv"
            previous = path.read_bytes()
            newline = "\r\n" if b"\r\n" in previous else "\n"
            with path.open("a", encoding="utf-8", newline="") as file:
                if not previous.endswith(b"\n"):
                    file.write(newline)
                writer = csv.DictWriter(file, fieldnames=("date", "value"), lineterminator=newline)
                writer.writerows(rows)
        write_json(directory / "series.json", series)
        write_json(directory / "coverage.json", coverage)

    if fetchers:
        write_json(directory / "sources.json", metadata)
    LOG.info("Data as of %s", coverage["window"][1])


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(message)s")
    refresh(Path(__file__).resolve().parents[1] / "data" / "tickers", datetime.now(timezone.utc).date())
