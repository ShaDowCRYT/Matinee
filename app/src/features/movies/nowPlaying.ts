import { useQuery } from "@tanstack/react-query";

import { apiFetch } from "../../api/client";

type NowPlayingResponse = {
  results?: { title?: string }[];
};

export function useNowPlayingTitles(): string[] {
  const { data } = useQuery({
    queryKey: ["movies", "now-playing", "titles"],
    queryFn: async () => {
      const response = await apiFetch("/movies/now-playing", { method: "GET" });
      if (!response.ok) return [];
      const body = (await response.json()) as NowPlayingResponse;
      return (body.results ?? [])
        .map((item) => item.title?.trim())
        .filter((title): title is string => Boolean(title))
        .slice(0, 4);
    },
    retry: false,
    staleTime: 5 * 60_000,
  });
  return data ?? [];
}
