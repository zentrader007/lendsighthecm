// Serverless proxy for live Constant Maturity Treasury rates.
//
// The app is a static site, so the browser can't fetch the source directly
// (CORS). This function runs server-side on Vercel and returns the most recent
// 1-year and 10-year CMT rates as decimals, from the U.S. Treasury's daily par
// yield curve. Treasury publishes it as both CSV and XML at unrelated URLs; it
// has changed the CSV URL without notice before, so each month is tried as CSV
// and then as XML. The client falls back to its manual values on any error.

const BASE = 'https://home.treasury.gov/resource-center/data-chart-center/interest-rates';
const TIMEOUT_MS = 6000; // 4 attempts at most, inside the 30s maxDuration

const yyyymm = (d) => `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, '0')}`;

// Newest row with numeric 1yr & 10yr values. Columns are found by name because
// Treasury adds maturities over time (the 1.5 Month column shifted the rest).
function parseCsv(csv) {
  const [header, ...lines] = csv.trim().split(/\r?\n/);
  const names = header.split(',').map((h) => h.replace(/"/g, '').trim());
  const iOne = names.indexOf('1 Yr');
  const iTen = names.indexOf('10 Yr');
  if (iOne < 0 || iTen < 0) return null;
  for (const line of lines) {
    const cols = line.split(',');
    const one = parseFloat(cols[iOne]);
    const ten = parseFloat(cols[iTen]);
    if (Number.isFinite(one) && Number.isFinite(ten)) return { one, ten, date: cols[0].trim() };
  }
  return null;
}

// The XML feed lists oldest first, so read it from the end.
function parseXml(xml) {
  const field = (entry, name) =>
    (entry.match(new RegExp(`<d:${name}(?:\\s[^>]*)?>([^<]+)<`)) || [])[1];
  for (const entry of xml.split('<entry>').slice(1).reverse()) {
    const one = parseFloat(field(entry, 'BC_1YEAR'));
    const ten = parseFloat(field(entry, 'BC_10YEAR'));
    const [y, m, d] = (field(entry, 'NEW_DATE') || '').slice(0, 10).split('-');
    if (Number.isFinite(one) && Number.isFinite(ten) && d) return { one, ten, date: `${m}/${d}/${y}` };
  }
  return null;
}

const SOURCES = [
  {
    name: 'CSV',
    url: (month) =>
      `${BASE}/daily-treasury-rates.csv/all/${month}?type=daily_treasury_yield_curve&field_tdr_date_value_month=${month}&page&_format=csv`,
    parse: parseCsv,
  },
  {
    name: 'XML',
    url: (month) =>
      `${BASE}/pages/xml?data=daily_treasury_yield_curve&field_tdr_date_value_month=${month}`,
    parse: parseXml,
  },
];

async function fetchText(url) {
  const res = await fetch(url, {
    signal: AbortSignal.timeout(TIMEOUT_MS),
    headers: { 'User-Agent': 'Mozilla/5.0 (compatible; lendsight-hecm/1.0)' },
  });
  if (!res.ok) throw new Error(`responded ${res.status}`);
  return res.text();
}

async function latestRates(now) {
  // Last month covers the first days of a month, before anything is published
  // (Treasury may answer that with an empty file or with an error).
  const prev = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));
  const failures = [];
  for (const month of [yyyymm(now), yyyymm(prev)]) {
    for (const source of SOURCES) {
      try {
        const parsed = source.parse(await fetchText(source.url(month)));
        if (parsed) return parsed;
        failures.push(`${source.name} ${month}: no rates`);
      } catch (err) {
        failures.push(`${source.name} ${month}: ${(err && err.message) || err}`);
      }
    }
  }
  throw new Error(`Treasury unavailable (${failures.join('; ')})`);
}

module.exports = async function handler(_req, res) {
  try {
    const { one, ten, date } = await latestRates(new Date());
    // Treasury reports percent (4.38); the engine wants a decimal (0.0438). Round
    // to shed binary-float noise so the editable field shows a tidy value.
    const toDecimal = (pct) => Number((pct / 100).toFixed(6));
    res.setHeader('Cache-Control', 's-maxage=3600, stale-while-revalidate=86400');
    res.status(200).json({
      cmt10yr: toDecimal(ten),
      cmt1yr: toDecimal(one),
      asOf: date,
      source: 'U.S. Treasury daily par yield curve (1 Yr / 10 Yr CMT)',
    });
  } catch (err) {
    console.error(err);
    res.status(502).json({ error: String((err && err.message) || err) });
  }
};
