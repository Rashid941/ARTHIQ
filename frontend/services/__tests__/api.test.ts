import { getApiBaseUrlCandidates } from "../api";

describe("API base URL selection", () => {
  it("keeps the configured Web URL as the only Web target", () => {
    expect(
      getApiBaseUrlCandidates("web", " https://api.example.test/// ", "http://native.test",),
    ).toEqual(["https://api.example.test"]);
  });

  it("prefers the adb reverse endpoint for Android Gradle builds", () => {
    expect(
      getApiBaseUrlCandidates("android", "http://web.test", "http://10.0.2.2:8000",),
    ).toEqual(["http://127.0.0.1:8000", "http://10.0.2.2:8000"]);
  });

  it("removes duplicate Android targets", () => {
    expect(
      getApiBaseUrlCandidates("android", "http://web.test", "http://127.0.0.1:8000/",),
    ).toEqual(["http://127.0.0.1:8000"]);
  });
});
