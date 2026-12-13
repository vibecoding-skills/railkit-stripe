/**
 * Currencies Tokentill prices in, and which one a buyer sees.
 * Rates for all of them come from the ECB reference feed (see fx.ts).
 */
export const CURRENCIES = ["usd", "eur", "gbp", "jpy", "aud", "cad", "sgd", "chf", "brl", "mxn", "inr"] as const;
export type CurrencyCode = (typeof CURRENCIES)[number];

/** Currencies (other than USD) fetched from the FX feed. */
export const FX_CODES = CURRENCIES.filter((c) => c !== "usd").map((c) => c.toUpperCase());

const ZERO_DECIMAL = new Set(["jpy"]);

export function isCurrency(c: string | null | undefined): c is CurrencyCode {
  return !!c && (CURRENCIES as readonly string[]).includes(c.toLowerCase());
}

/** Major units → Stripe minor units (cents, or yen for JPY). */
export function toMinor(amount: number, currency: string): number {
  return Math.round(amount * (ZERO_DECIMAL.has(currency.toLowerCase()) ? 1 : 100));
}
export function fromMinor(minor: number, currency: string): number {
  return ZERO_DECIMAL.has(currency.toLowerCase()) ? minor : minor / 100;
}
/** Minor units as a decimal string, for unit_amount_decimal. */
export function toMinorDecimal(amount: number, currency: string): string {
  return (amount * (ZERO_DECIMAL.has(currency.toLowerCase()) ? 1 : 100)).toFixed(8);
}
/** Round a converted price the way people expect to see it. */
export function roundPrice(amount: number, currency: string): number {
  const c = currency.toLowerCase();
  if (c === "jpy" || c === "inr") return Math.round(amount);
  return Number(amount.toFixed(2));
}

const EUROZONE = [
  "AT", "BE", "HR", "CY", "EE", "FI", "FR", "DE", "GR", "IE", "IT", "LV", "LT", "LU", "MT", "NL", "PT", "SK", "SI", "ES",
  "MC", "SM", "VA", "AD", "ME", "XK",
];
const COUNTRY_CURRENCY: Record<string, CurrencyCode> = {
  ...Object.fromEntries(EUROZONE.map((c) => [c, "eur" as CurrencyCode])),
  GB: "gbp", GG: "gbp", JE: "gbp", IM: "gbp",
  JP: "jpy", AU: "aud", CA: "cad", SG: "sgd", CH: "chf", LI: "chf", BR: "brl", MX: "mxn", IN: "inr",
};

export function currencyForCountry(country: string | null | undefined): CurrencyCode {
  return COUNTRY_CURRENCY[(country || "").toUpperCase()] ?? "usd";
}

export function normalizeCountry(country: string | null | undefined): string | null {
  const c = (country || "").trim().toUpperCase();
  return /^[A-Z]{2}$/.test(c) ? c : null;
}

export interface RegionDefault {
  id: string;
  name: string;
  countries: string[];
  percentOff: number;
}

/** Starting purchasing-power discounts; the owner can change or turn off each. */
export const DEFAULT_REGIONS: RegionDefault[] = [
  { id: "in", name: "India", countries: ["IN"], percentOff: 40 },
  { id: "south-asia", name: "Pakistan, Bangladesh, Sri Lanka, Nepal", countries: ["PK", "BD", "LK", "NP"], percentOff: 40 },
  { id: "sea", name: "Southeast Asia", countries: ["ID", "PH", "VN", "TH", "MY", "KH", "LA", "MM"], percentOff: 30 },
  { id: "latam", name: "Latin America", countries: ["BR", "MX", "AR", "CO", "CL", "PE", "UY", "PY", "BO", "EC", "VE", "GT", "HN", "SV", "NI", "CR", "PA", "DO"], percentOff: 30 },
  { id: "africa", name: "Africa", countries: ["NG", "KE", "GH", "EG", "ZA", "MA", "TZ", "UG", "RW", "ET", "SN", "CI", "CM", "DZ", "TN", "ZM", "ZW"], percentOff: 35 },
  { id: "eastern-europe", name: "Eastern Europe & Central Asia", countries: ["UA", "MD", "GE", "AM", "AZ", "KZ", "UZ", "KG", "TJ", "RS", "BA", "MK", "AL", "TR"], percentOff: 25 },
];
