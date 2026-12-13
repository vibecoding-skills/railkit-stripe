/** Best guess of the visitor's country from their time zone, then browser language. Client-side only. */
const TZ: Record<string, string> = {
  "Asia/Kolkata": "IN", "Asia/Calcutta": "IN", "Europe/London": "GB", "Europe/Dublin": "IE", "Europe/Berlin": "DE",
  "Europe/Paris": "FR", "Europe/Madrid": "ES", "Europe/Rome": "IT", "Europe/Amsterdam": "NL", "Europe/Brussels": "BE",
  "Europe/Vienna": "AT", "Europe/Lisbon": "PT", "Europe/Helsinki": "FI", "Europe/Athens": "GR", "Europe/Zurich": "CH",
  "Europe/Stockholm": "SE", "Europe/Oslo": "NO", "Europe/Copenhagen": "DK", "Europe/Warsaw": "PL", "Europe/Prague": "CZ",
  "Europe/Kyiv": "UA", "Europe/Kiev": "UA", "Europe/Istanbul": "TR", "Asia/Tokyo": "JP", "Asia/Singapore": "SG",
  "Asia/Jakarta": "ID", "Asia/Manila": "PH", "Asia/Bangkok": "TH", "Asia/Ho_Chi_Minh": "VN", "Asia/Kuala_Lumpur": "MY",
  "Asia/Karachi": "PK", "Asia/Dhaka": "BD", "Asia/Colombo": "LK", "Asia/Kathmandu": "NP", "Asia/Dubai": "AE",
  "Asia/Seoul": "KR", "Asia/Hong_Kong": "HK", "Asia/Taipei": "TW", "Australia/Sydney": "AU", "Australia/Melbourne": "AU",
  "Australia/Brisbane": "AU", "Australia/Perth": "AU", "Pacific/Auckland": "NZ", "America/Toronto": "CA",
  "America/Vancouver": "CA", "America/Sao_Paulo": "BR", "America/Mexico_City": "MX", "America/Argentina/Buenos_Aires": "AR",
  "America/Bogota": "CO", "America/Santiago": "CL", "America/Lima": "PE", "Africa/Lagos": "NG", "Africa/Nairobi": "KE",
  "Africa/Johannesburg": "ZA", "Africa/Cairo": "EG", "Africa/Accra": "GH", "Africa/Casablanca": "MA",
};

export function guessCountry(): string {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || "";
    if (TZ[tz]) return TZ[tz];
    if (tz.startsWith("America/") || tz.startsWith("US/")) return "US";
    const lang = (navigator.language || "").split("-")[1];
    if (lang && lang.length === 2) return lang.toUpperCase();
  } catch {
    // fall through
  }
  return "US";
}

/** Countries offered in "Buying from" pickers (anything else can still be detected). */
export const COUNTRY_CHOICES: Array<[string, string]> = [
  ["US", "United States"], ["GB", "United Kingdom"], ["DE", "Germany"], ["FR", "France"], ["ES", "Spain"],
  ["IT", "Italy"], ["NL", "Netherlands"], ["IE", "Ireland"], ["CH", "Switzerland"], ["JP", "Japan"],
  ["AU", "Australia"], ["CA", "Canada"], ["SG", "Singapore"], ["BR", "Brazil"], ["MX", "Mexico"],
  ["AR", "Argentina"], ["ID", "Indonesia"], ["PH", "Philippines"], ["VN", "Vietnam"], ["NG", "Nigeria"],
  ["KE", "Kenya"], ["ZA", "South Africa"], ["PK", "Pakistan"], ["BD", "Bangladesh"], ["TR", "Türkiye"],
  ["UA", "Ukraine"], ["AE", "United Arab Emirates"], ["IN", "India"],
];
