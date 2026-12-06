import { useCallback, useEffect, useRef, useState } from "react";
import {
  DashboardLoadRequest,
  DashboardLoadState,
  DashboardRepositoryError,
  DashboardRepository,
} from "../services/dashboard/types";

export function useDashboardPresentation(
  repository: DashboardRepository,
  request: DashboardLoadRequest
) {
  const [state, setState] = useState<DashboardLoadState>(() => ({
    status: "loading",
    provenance: repository.provenance,
    business: repository.previewBusiness,
    connectivityStatus: repository.provenance.kind === "api" ? "loading" : "not-applicable",
  }));
  const requestId = useRef(0);
  const lastPeriod = useRef(request.period);

  const reload = useCallback(async () => {
    const currentRequestId = requestId.current + 1;
    requestId.current = currentRequestId;
    const samePeriod = lastPeriod.current === request.period;
    lastPeriod.current = request.period;
    setState((previous) => samePeriod && (previous.status === "ready" || previous.status === "empty")
      ? { ...previous, refreshing: true }
      : {
          status: "loading",
          provenance: repository.provenance,
          business: repository.previewBusiness,
          connectivityStatus: repository.provenance.kind === "api" ? "loading" : "not-applicable",
        });
    try {
      const nextState = await repository.load(request);
      if (requestId.current === currentRequestId) setState(nextState);
    } catch (error) {
      if (requestId.current === currentRequestId) {
        setState({
          status: "error",
          provenance: repository.provenance,
          business: repository.previewBusiness,
          message: error instanceof Error ? error.message : "Unable to load dashboard data.",
          connectivityStatus:
            error instanceof DashboardRepositoryError
              ? error.connectivityStatus
              : repository.provenance.kind === "api"
                ? "error"
                : "not-applicable",
        });
      }
    }
  }, [repository, request]);

  useEffect(() => {
    void reload();
    return () => {
      requestId.current += 1;
    };
  }, [reload]);

  return { state, reload };
}
