import { apiRequest } from "../api";
import {
  isE164PhoneShape,
  requestPhoneLinkCode,
  verifyPhoneLinkCode,
} from "../auth";
import {
  formatPhoneNationalPreview,
  getPhoneCountryForRegion,
  getPhoneCountryForLocale,
  getPhoneDraftForCountrySelection,
  getPhoneInputUpdate,
  getPhoneLinkDestination,
  PHONE_COUNTRIES,
  parsePhoneInput,
  parsePastedInternationalPhone,
  searchPhoneCountries,
} from "../phoneCountries";

jest.mock("../api", () => ({
  apiRequest: jest.fn(),
}));

const mockedApiRequest = jest.mocked(apiRequest);

describe("existing-account phone linking API", () => {
  beforeEach(() => {
    mockedApiRequest.mockReset();
  });

  it("requires an international phone format before the screen enables a request", () => {
    expect(isE164PhoneShape("9876543210")).toBe(false);
    expect(isE164PhoneShape("+91 98765 43210")).toBe(true);
    expect(isE164PhoneShape("+123")).toBe(false);
  });

  it("selects the country calling code from the device locale region", () => {
    expect(getPhoneCountryForLocale("en-IN").code).toBe("+91");
    expect(getPhoneCountryForLocale("en-GB").code).toBe("+44");
    expect(getPhoneCountryForLocale("en-unknown").code).toBe("+91");
  });

  it("uses the complete numbering-plan country dataset and searchable dial codes", () => {
    expect(PHONE_COUNTRIES.length).toBeGreaterThan(240);
    expect(new Set(PHONE_COUNTRIES.map(({ region }) => region)).size).toBe(PHONE_COUNTRIES.length);
    expect(searchPhoneCountries("United Kingdom").map(({ region }) => region)).toContain("GB");
    expect(searchPhoneCountries("+971").map(({ region }) => region)).toContain("AE");
    expect(searchPhoneCountries("1").some(({ region }) => region === "US")).toBe(true);
    expect(searchPhoneCountries("+1").some(({ region }) => region === "CA")).toBe(true);
  });

  it("builds the same international destination from a local number", () => {
    const india = getPhoneCountryForRegion("IN");
    expect(india).toBeDefined();
    expect(getPhoneLinkDestination(india!, "09876543210")).toBe("+919876543210");
  });

  it("parses Indian local and international numbers to the same E.164 destination", () => {
    const india = getPhoneCountryForRegion("IN");
    expect(india).toBeDefined();
    expect(getPhoneLinkDestination(india!, "98765 43210")).toBe("+919876543210");
    expect(getPhoneLinkDestination(india!, "+91 98765 43210")).toBe("+919876543210");
  });

  it.each([
    ["+44 20 7031 3000", "GB", "+442070313000"],
    ["+971 50 123 4567", "AE", "+971501234567"],
  ])("detects international destinations %s", (number, region, e164) => {
    const parsed = parsePhoneInput(number, getPhoneCountryForRegion("IN")!);
    expect(parsed?.country?.region).toBe(region);
    expect(parsed?.isValid).toBe(true);
    expect(parsed?.e164).toBe(e164);
  });

  it("distinguishes US and Canadian destinations that share +1", () => {
    const us = parsePhoneInput("+1 650 253 0000", getPhoneCountryForRegion("IN")!);
    const canada = parsePhoneInput("+1 416 555 0123", getPhoneCountryForRegion("US")!);
    expect(us?.country?.region).toBe("US");
    expect(canada?.country?.region).toBe("CA");
    expect(us?.e164).toBe("+16502530000");
    expect(canada?.e164).toBe("+14165550123");
  });

  it("does not infer a local number's country independently of selected region", () => {
    const localDigits = "6502530000";
    const us = parsePhoneInput(localDigits, getPhoneCountryForRegion("US")!);
    const india = parsePhoneInput(localDigits, getPhoneCountryForRegion("IN")!);
    expect(us?.isInternational).toBe(false);
    expect(india?.isInternational).toBe(false);
    expect(us?.e164).not.toBe(india?.e164);
  });

  it("rejects invalid numbers and only accepts a complete valid international paste", () => {
    const india = getPhoneCountryForRegion("IN")!;
    expect(getPhoneLinkDestination(india, "+123")).toBe("");
    expect(parsePastedInternationalPhone("+123")).toBeNull();
    expect(parsePastedInternationalPhone("+44 20 7031 3000")?.country.region).toBe("GB");
  });

  it("detects typed international input without rewriting the active draft", () => {
    const india = getPhoneCountryForRegion("IN")!;
    const typed = "+44 20 7031 3000";
    expect(getPhoneInputUpdate(typed, india)).toEqual({
      draft: typed,
      country: getPhoneCountryForRegion("GB"),
    });
    expect(formatPhoneNationalPreview(getPhoneCountryForRegion("GB")!, typed)).toBe("020 7031 3000");
  });

  it("detects pasted numbers without rewriting the draft and preserves manual local input", () => {
    const india = getPhoneCountryForRegion("IN")!;
    const pastedValue = "+91 98765 43210";
    const pasted = getPhoneInputUpdate(pastedValue, getPhoneCountryForRegion("GB")!);
    expect(pasted).toEqual({ draft: pastedValue, country: india });
    expect(getPhoneDraftForCountrySelection("+44 20 7031 3000", getPhoneCountryForRegion("GB")!))
      .toBe("2070313000");
    expect(getPhoneDraftForCountrySelection("98765 43210", india)).toBe("98765 43210");
  });

  it("uses one normalized E.164 destination for OTP request and verification", async () => {
    const destination = getPhoneLinkDestination(
      getPhoneCountryForRegion("IN")!,
      "+91 98765 43210",
    );
    mockedApiRequest
      .mockResolvedValueOnce({
        verification_id: "phone-link-consistency-test",
        expires_in: 300,
        resend_after: 60,
        delivery_status: "provider_accepted",
        message: "Accepted.",
      })
      .mockResolvedValueOnce({
        verified: true,
        phone_verified: true,
        phone_masked: "***3210",
      });

    await requestPhoneLinkCode(destination, undefined, "session-access-token");
    await verifyPhoneLinkCode({
      verificationId: "phone-link-consistency-test",
      phone: destination,
      code: "123456",
    }, "session-access-token");

    expect(mockedApiRequest).toHaveBeenCalledTimes(2);
    expect(mockedApiRequest.mock.calls[0]?.[1]).toMatchObject({
      body: JSON.stringify({ phone: destination }),
    });
    expect(mockedApiRequest.mock.calls[1]?.[1]).toMatchObject({
      body: JSON.stringify({
        verification_id: "phone-link-consistency-test",
        phone: destination,
        code: "123456",
      }),
    });
  });

  it("requests a code with the authenticated session and SMS Retriever app hash", async () => {
    const response = {
      verification_id: "phone-link-verification-id-0001",
      expires_in: 300,
      resend_after: 60,
      delivery_status: "provider_accepted" as const,
      message: "Accepted.",
    };
    mockedApiRequest.mockResolvedValueOnce(response);

    await requestPhoneLinkCode(" +16502530000 ", "AbC123xyZ+9", "session-access-token");

    expect(mockedApiRequest).toHaveBeenCalledWith(
      "/api/auth/phone/link/request",
      {
        method: "POST",
        body: JSON.stringify({
          phone: "+16502530000",
          app_hash: "AbC123xyZ+9",
        }),
      },
      "session-access-token",
    );
  });

  it("verifies the six-digit code without accepting a client account identifier", async () => {
    const response = {
      verified: true,
      phone_verified: true,
      phone_masked: "***0000",
    };
    mockedApiRequest.mockResolvedValueOnce(response);

    await verifyPhoneLinkCode({
      verificationId: "phone-link-verification-id-0002",
      phone: " +16502530000 ",
      code: "123456",
    }, "session-access-token");

    expect(mockedApiRequest).toHaveBeenCalledWith(
      "/api/auth/phone/link/verify",
      {
        method: "POST",
        body: JSON.stringify({
          verification_id: "phone-link-verification-id-0002",
          phone: "+16502530000",
          code: "123456",
        }),
      },
      "session-access-token",
    );
  });
});
