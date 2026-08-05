import { parsePhoneNumberWithError } from "libphonenumber-js";
import type { CountryCode } from "libphonenumber-js";

export function normalizePhone(raw: string, defaultCountry?: string | null): string | null {
  try {
    const phoneNumber = parsePhoneNumberWithError(
      raw,
      defaultCountry ? (defaultCountry as CountryCode) : undefined,
    );
    if (!phoneNumber.isValid()) return null;
    return phoneNumber.number; // E.164
  } catch {
    return null;
  }
}
