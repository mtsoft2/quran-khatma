/** Instrument reference data and the retail leverage caps that apply to it. */

export type AssetClass =
  | 'fx-major'
  | 'fx-minor'
  | 'metal-gold'
  | 'commodity'
  | 'index-major'
  | 'index-minor'
  | 'equity'
  | 'crypto';

/**
 * Maximum leverage a broker may offer a RETAIL client in the UK and EEA.
 *
 * These come from the ESMA product intervention measures of 2018, which each
 * national regulator has since made permanent, and the FCA's equivalent rules.
 * Professional clients are not subject to them.
 *
 * The classification that catches people out: ESMA defines a "major currency
 * pair" as any two of USD, EUR, JPY, GBP, CAD and CHF. AUD and NZD are absent,
 * so AUD/USD and NZD/USD are capped at 20:1, not 30:1.
 */
export const RETAIL_LEVERAGE_CAP: Record<AssetClass, number> = {
  'fx-major': 30,
  'fx-minor': 20,
  'metal-gold': 20,
  'index-major': 20,
  commodity: 10,
  'index-minor': 10,
  equity: 5,
  crypto: 2,
};

export const ASSET_CLASS_LABEL: Record<AssetClass, string> = {
  'fx-major': 'Major currency pair',
  'fx-minor': 'Non-major currency pair',
  'metal-gold': 'Gold',
  'index-major': 'Major equity index',
  commodity: 'Commodity (excluding gold)',
  'index-minor': 'Non-major equity index',
  equity: 'Individual equity',
  crypto: 'Cryptocurrency',
};

export type Instrument = {
  symbol: string;
  label: string;
  /** Currency being bought or sold. */
  base: string;
  /** Currency the price is expressed in — profit and loss accrue here. */
  quote: string;
  /** Price increment of one pip (or one point, for indices). */
  pipSize: number;
  /** Units of the base instrument in 1.00 standard lot. */
  contractSize: number;
  assetClass: AssetClass;
  /** Decimal places to display prices at. */
  priceDecimals: number;
};

/** ESMA major currencies — any pair drawn from this set is a "major pair". */
const MAJOR_CURRENCIES = new Set(['USD', 'EUR', 'JPY', 'GBP', 'CAD', 'CHF']);

function fx(base: string, quote: string): Instrument {
  const isJpyQuote = quote === 'JPY';
  const isMajor = MAJOR_CURRENCIES.has(base) && MAJOR_CURRENCIES.has(quote);
  return {
    symbol: `${base}${quote}`,
    label: `${base}/${quote}`,
    base,
    quote,
    pipSize: isJpyQuote ? 0.01 : 0.0001,
    contractSize: 100_000,
    assetClass: isMajor ? 'fx-major' : 'fx-minor',
    priceDecimals: isJpyQuote ? 3 : 5,
  };
}

export const INSTRUMENTS: Instrument[] = [
  // Majors — 30:1
  fx('EUR', 'USD'), fx('GBP', 'USD'), fx('USD', 'JPY'), fx('USD', 'CHF'),
  fx('USD', 'CAD'), fx('EUR', 'GBP'), fx('EUR', 'JPY'), fx('GBP', 'JPY'),
  fx('EUR', 'CHF'), fx('CHF', 'JPY'), fx('CAD', 'JPY'), fx('EUR', 'CAD'),
  fx('GBP', 'CHF'),
  // Non-majors — 20:1. AUD and NZD are not ESMA major currencies.
  fx('AUD', 'USD'), fx('NZD', 'USD'), fx('AUD', 'JPY'), fx('NZD', 'JPY'),
  fx('AUD', 'NZD'), fx('EUR', 'AUD'), fx('GBP', 'AUD'), fx('USD', 'SEK'),
  fx('USD', 'NOK'), fx('USD', 'MXN'), fx('USD', 'ZAR'), fx('USD', 'TRY'),
  fx('USD', 'SGD'), fx('EUR', 'PLN'), fx('USD', 'HUF'),
  // Metals
  {
    symbol: 'XAUUSD', label: 'Gold (XAU/USD)', base: 'XAU', quote: 'USD',
    pipSize: 0.01, contractSize: 100, assetClass: 'metal-gold', priceDecimals: 2,
  },
  {
    symbol: 'XAGUSD', label: 'Silver (XAG/USD)', base: 'XAG', quote: 'USD',
    pipSize: 0.001, contractSize: 5_000, assetClass: 'commodity', priceDecimals: 3,
  },
  // Energy
  {
    symbol: 'WTI', label: 'Crude Oil (WTI)', base: 'WTI', quote: 'USD',
    pipSize: 0.01, contractSize: 1_000, assetClass: 'commodity', priceDecimals: 2,
  },
  // Major indices — 20:1
  {
    symbol: 'US500', label: 'S&P 500', base: 'US500', quote: 'USD',
    pipSize: 0.1, contractSize: 1, assetClass: 'index-major', priceDecimals: 2,
  },
  {
    symbol: 'US100', label: 'Nasdaq 100', base: 'US100', quote: 'USD',
    pipSize: 0.1, contractSize: 1, assetClass: 'index-major', priceDecimals: 2,
  },
  {
    symbol: 'GER40', label: 'DAX 40', base: 'GER40', quote: 'EUR',
    pipSize: 0.1, contractSize: 1, assetClass: 'index-major', priceDecimals: 2,
  },
  {
    symbol: 'UK100', label: 'FTSE 100', base: 'UK100', quote: 'GBP',
    pipSize: 0.1, contractSize: 1, assetClass: 'index-major', priceDecimals: 2,
  },
  // Crypto — 2:1
  {
    symbol: 'BTCUSD', label: 'Bitcoin (BTC/USD)', base: 'BTC', quote: 'USD',
    pipSize: 1, contractSize: 1, assetClass: 'crypto', priceDecimals: 2,
  },
  {
    symbol: 'ETHUSD', label: 'Ethereum (ETH/USD)', base: 'ETH', quote: 'USD',
    pipSize: 0.1, contractSize: 1, assetClass: 'crypto', priceDecimals: 2,
  },
];

export const ACCOUNT_CURRENCIES = [
  'USD', 'EUR', 'GBP', 'CHF', 'JPY', 'CAD', 'AUD', 'NZD', 'SEK', 'NOK',
  'PLN', 'SGD', 'ZAR', 'AED',
] as const;

export function findInstrument(symbol: string): Instrument | undefined {
  return INSTRUMENTS.find((i) => i.symbol === symbol);
}
