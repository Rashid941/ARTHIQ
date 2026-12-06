jest.mock("@react-native-async-storage/async-storage", () => ({
  __esModule: true,
  default: {
    getItem: jest.fn(),
    setItem: jest.fn(),
    removeItem: jest.fn(),
  },
}));

import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  clearExplicitLogoutMarker,
  hasExplicitLogoutMarker,
  markExplicitlyLoggedOut,
} from "../session";

const storage = AsyncStorage as jest.Mocked<typeof AsyncStorage>;

describe("explicit logout persistence", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("persists an explicit logout marker and recognizes it during startup", async () => {
    storage.getItem.mockResolvedValue("true");

    await markExplicitlyLoggedOut();

    expect(storage.setItem).toHaveBeenCalledWith("arthiq_explicit_logout", "true");
    await expect(hasExplicitLogoutMarker()).resolves.toBe(true);
    expect(storage.getItem).toHaveBeenCalledWith("arthiq_explicit_logout");
  });

  it("clears the marker only when establishing a new authenticated session", async () => {
    await clearExplicitLogoutMarker();

    expect(storage.removeItem).toHaveBeenCalledWith("arthiq_explicit_logout");
  });
});
