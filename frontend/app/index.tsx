import { Redirect } from "expo-router";
import { useLocalSearchParams } from "expo-router";

export default function Index() {
  const params = useLocalSearchParams<{
    dashboardSource?: string;
    dashboardScenario?: string;
  }>();
  const fixtureParams = __DEV__ && params.dashboardSource === "fixtures"
    ? {
        dashboardSource: "fixtures" as const,
        ...(typeof params.dashboardScenario === "string"
          ? { dashboardScenario: params.dashboardScenario }
          : {}),
      }
    : null;

  return (
    <Redirect
      href={fixtureParams
        ? { pathname: "/(auth)/login", params: fixtureParams }
        : "/(auth)/login"}
    />
  );
}
