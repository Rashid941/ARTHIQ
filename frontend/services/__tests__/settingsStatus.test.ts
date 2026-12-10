import {
  getAppVersionLabel,
  getBuildVersionLabel,
  getWhatsappStatusLabel,
} from "../settingsStatus";

describe("Settings status presentation", () => {
  it("does not claim a WhatsApp delivery connection", () => {
    expect(getWhatsappStatusLabel("configured_not_verified"))
      .toBe("Configured; delivery not verified");
    expect(getWhatsappStatusLabel("not_connected"))
      .toBe("Not connected");
  });

  it("reports only available app version/build values", () => {
    expect(getAppVersionLabel("1.0.0", "0.0.0")).toBe("1.0.0");
    expect(getAppVersionLabel(null, "1.0.0")).toBe("1.0.0");
    expect(getAppVersionLabel(null, null)).toBe("Unknown");
    expect(getBuildVersionLabel("42")).toBe("42");
    expect(getBuildVersionLabel(null)).toBe("Unknown");
  });
});
