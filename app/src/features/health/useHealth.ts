import { useQuery } from "@tanstack/react-query";

import { getHealth } from "../../api/client";

export const healthQueryKey = ["health"] as const;

export function useHealth() {
  return useQuery({
    queryKey: healthQueryKey,
    queryFn: getHealth,
    retry: 1,
    staleTime: 30_000,
  });
}
