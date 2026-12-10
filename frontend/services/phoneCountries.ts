import countries from "i18n-iso-countries";
import englishLocale from "i18n-iso-countries/langs/en.json";
import {
  AsYouType,
  getCountries,
  getCountryCallingCode,
  parsePhoneNumberFromString,
  type CountryCode,
} from "libphonenumber-js/max";

countries.registerLocale(englishLocale);

export type PhoneCountry = {
  name: string;
  region: CountryCode;
  code: string;
  flag: string;
};

function getFlag(region: string): string {
  return Array.from(region)
    .map((letter) => String.fromCodePoint(0x1f1e6 + letter.charCodeAt(0) - 65))
    .join("");
}

export const PHONE_COUNTRIES: PhoneCountry[] = getCountries()
  .map((region) => {
    const name = countries.getName(region, "en");
    if (!name) return null;
    return {
      name,
      region,
      code: `+${getCountryCallingCode(region)}`,
      flag: getFlag(region),
    };
  })
  .filter((country): country is PhoneCountry => country !== null)
  .sort((left, right) => left.name.localeCompare(right.name));

export function getPhoneCountryForRegion(region: string | undefined): PhoneCountry | undefined {
  return PHONE_COUNTRIES.find((country) => country.region === region);
}

export function getPhoneCountryForLocale(locale: string): PhoneCountry {
  const region = locale
    .split(/[-_]/)
    .slice(1)
    .find((part) => /^[A-Za-z]{2}$/.test(part))
    ?.toUpperCase();
  return getPhoneCountryForRegion(region) ?? getPhoneCountryForRegion("IN") ?? PHONE_COUNTRIES[0];
}

export function searchPhoneCountries(query: string): PhoneCountry[] {
  const normalized = query.trim().toLocaleLowerCase();
  if (!normalized) return PHONE_COUNTRIES;

  const dialPrefix = normalized.replace(/\D/g, "");
  return PHONE_COUNTRIES.filter((country) =>
    country.name.toLocaleLowerCase().includes(normalized)
    || country.code.includes(normalized)
    || (!!dialPrefix && country.code.slice(1).startsWith(dialPrefix)),
  );
}

export function parsePhoneInput(value: string, selectedCountry: PhoneCountry) {
  const candidate = value.trim();
  if (!candidate) return null;

  const parsed = candidate.startsWith("+")
    ? parsePhoneNumberFromString(candidate, { extract: false })
    : parsePhoneNumberFromString(candidate, {
      defaultCountry: selectedCountry.region,
      extract: false,
    });
  if (!parsed) return null;

  return {
    country: getPhoneCountryForRegion(parsed.country),
    e164: parsed.number,
    nationalNumber: parsed.nationalNumber,
    isPossible: parsed.isPossible(),
    isValid: parsed.isValid(),
    isInternational: candidate.startsWith("+"),
  };
}

export function parsePastedInternationalPhone(value: string) {
  const candidate = value.trim();
  if (!candidate.startsWith("+")) return null;

  const parsed = parsePhoneNumberFromString(candidate, { extract: false });
  const country = getPhoneCountryForRegion(parsed?.country);
  if (!parsed || !country || !parsed.isPossible() || !parsed.isValid()) return null;

  return { country, nationalNumber: parsed.nationalNumber };
}

export function getPhoneInputUpdate(value: string, selectedCountry: PhoneCountry): {
  draft: string;
  country?: PhoneCountry;
} {
  const pasted = parsePastedInternationalPhone(value);
  const draft = value.slice(0, 25);
  if (pasted) return { draft, country: pasted.country };
  const parsed = draft.trim().startsWith("+")
    ? parsePhoneInput(draft, selectedCountry)
    : null;
  return parsed?.country && parsed.isPossible && parsed.isValid
    ? { draft, country: parsed.country }
    : { draft };
}

export function getPhoneDraftForCountrySelection(
  value: string,
  currentCountry: PhoneCountry,
): string {
  const candidate = value.trim();
  if (!candidate.startsWith("+")) return value;
  return parsePhoneInput(candidate, currentCountry)?.nationalNumber ?? value;
}

export function formatPhoneNationalPreview(country: PhoneCountry, value: string): string {
  const candidate = value.trim();
  if (!candidate) return "";
  if (candidate.startsWith("+")) {
    return parsePhoneNumberFromString(candidate, { extract: false })?.formatNational() ?? candidate;
  }
  return new AsYouType(country.region).input(candidate);
}

export function getPhoneLinkDestination(country: PhoneCountry, value: string): string {
  const parsed = parsePhoneInput(value, country);
  return parsed?.isPossible && parsed.isValid ? parsed.e164 : "";
}

export function isE164PhoneShape(value: string): boolean {
  const parsed = parsePhoneNumberFromString(value, { extract: false });
  return Boolean(parsed?.isPossible() && parsed.isValid());
}
