// Serverless proxy for live Constant Maturity Treasury rates.
//
// The app is a static site, so the browser can't fetch the source directly
// (CORS). This function runs server-side on Vercel and returns the most recent
// 1-year and 10-year CMT rates as decimals. Any one feed can move or go down
// without notice (Treasury's CSV URL and FRED both have), so several are tried
// in order: Treasury first because it posts same-day, then the Federal Reserve,
// which republishes the same figures a day later from separate sites. The
// client warns and keeps its manual values if every source fails.

const TREASURY = 'https://home.treasury.gov/resource-center/data-chart-center/interest-rates';
const TIMEOUT_MS = 5000; // 5 sources at most, inside the 30s maxDuration

const yyyymm = (d) => `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, '0')}`;

const isoDate = (s) => {
  const us = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(s);
  return us ? `${us[3]}-${us[1]}-${us[2]}` : s.slice(0, 10);
};

// Most recent row with a real date and both rates; holidays can be blank.
function newest(rows) {
  let best = null;
  for (const { date, one, ten } of rows) {
    const row = { date: isoDate(date || ''), one: parseFloat(one), ten: parseFloat(ten) };
    if (!/^\d{4}-\d{2}-\d{2}$/.test(row.date) || !(row.one > 0) || !(row.ten > 0)) continue;
    if (!best || row.date > best.date) best = row;
  }
  return best;
}

// Columns are found by name: feeds carry preamble rows and add maturities.
const csvParser = (oneName, tenName) => (text) => {
  const lines = text.trim().split(/\r?\n/).map((l) => l.split(',').map((c) => c.replace(/"/g, '').trim()));
  const h = lines.findIndex((cols) => cols.includes(oneName) && cols.includes(tenName));
  if (h < 0) return null;
  const iOne = lines[h].indexOf(oneName);
  const iTen = lines[h].indexOf(tenName);
  return newest(lines.slice(h + 1).map((c) => ({ date: c[0], one: c[iOne], ten: c[iTen] })));
};

function parseTreasuryXml(xml) {
  const field = (entry, name) =>
    (entry.match(new RegExp(`<d:${name}(?:\\s[^>]*)?>([^<]+)<`)) || [])[1];
  return newest(
    xml.split('<entry>').slice(1).map((e) => ({
      date: field(e, 'NEW_DATE'),
      one: field(e, 'BC_1YEAR'),
      ten: field(e, 'BC_10YEAR'),
    })),
  );
}

function sources(now) {
  const month = yyyymm(now);
  const prevMonth = yyyymm(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1)));
  const since = new Date(now.getTime() - 30 * 86400000).toISOString().slice(0, 10);
  const treasuryCsv = (m) =>
    `${TREASURY}/daily-treasury-rates.csv/all/${m}?type=daily_treasury_yield_curve&field_tdr_date_value_month=${m}&page&_format=csv`;
  return [
    { name: 'U.S. Treasury (CSV)', url: treasuryCsv(month), parse: csvParser('1 Yr', '10 Yr') },
    {
      name: 'U.S. Treasury (XML)',
      url: `${TREASURY}/pages/xml?data=daily_treasury_yield_curve&field_tdr_date_value_month=${month}`,
      parse: parseTreasuryXml,
    },
    {
      name: 'Federal Reserve H.15',
      url: 'https://www.federalreserve.gov/datadownload/Output.aspx?rel=H15&series=bf17364827e38702b42a58cf8eaa3f78&lastobs=10&from=&to=&filetype=csv&label=include&layout=seriescolumn&type=package',
      parse: csvParser('RIFLGFCY01_N.B', 'RIFLGFCY10_N.B'),
    },
    {
      name: 'FRED',
      url: `https://fred.stlouisfed.org/graph/fredgraph.csv?id=DGS1,DGS10&cosd=${since}`,
      parse: csvParser('DGS1', 'DGS10'),
    },
    // Early in a month Treasury has published nothing yet for that month.
    { name: 'U.S. Treasury (last month)', url: treasuryCsv(prevMonth), parse: csvParser('1 Yr', '10 Yr') },
  ];
}

async function fetchText(url) {
  const res = await fetch(url, {
    signal: AbortSignal.timeout(TIMEOUT_MS),
    headers: { 'User-Agent': 'Mozilla/5.0 (compatible; lendsight-hecm/1.0)' },
  });
  if (!res.ok) throw new Error(`responded ${res.status}`);
  return res.text();
}

async function latestRates(now) {
  const failures = [];
  for (const { name, url, parse } of sources(now)) {
    try {
      const rates = parse(await fetchText(url));
      if (rates) {
        if (failures.length) console.warn(`Using ${name}. Failed: ${failures.join('; ')}`);
        return { ...rates, source: name };
      }
      failures.push(`${name}: no rates`);
    } catch (err) {
      failures.push(`${name}: ${(err && err.message) || err}`);
    }
  }
  throw new Error(`No rate source available (${failures.join('; ')})`);
}

module.exports = async function handler(_req, res) {
  try {
    const { one, ten, date, source } = await latestRates(new Date());
    // Sources report percent (4.38); the engine wants a decimal (0.0438). Round
    // to shed binary-float noise so the editable field shows a tidy value.
    const toDecimal = (pct) => Number((pct / 100).toFixed(6));
    const [y, m, d] = date.split('-');
    res.setHeader('Cache-Control', 's-maxage=3600, stale-while-revalidate=86400');
    res.status(200).json({
      cmt10yr: toDecimal(ten),
      cmt1yr: toDecimal(one),
      asOf: `${m}/${d}/${y}`,
      source,
    });
  } catch (err) {
    console.error(err);
    res.status(502).json({ error: String((err && err.message) || err) });
  }
};
