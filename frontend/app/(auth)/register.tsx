import { Redirect } from "expo-router";

/** Keep old registration links on the same three-screen authentication flow. */
export default function RegisterRouteAlias() {
  return <Redirect href="/(auth)/credentials?method=email&flow=signup" />;
}
