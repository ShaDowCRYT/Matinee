import type { ShowtimeCinemaGroup, ShowtimeDateGroup } from "../../api/types";

export function selectFirstCinemaForDate(
  dates: readonly ShowtimeDateGroup[],
  selectedDate: string | null | undefined,
): { date: string; cinemaGroup: ShowtimeCinemaGroup } | null {
  if (dates.length === 0) return null;
  const match =
    selectedDate !== null && selectedDate !== undefined
      ? dates.find((entry) => entry.date === selectedDate)
      : undefined;
  const chosen = match ?? dates[0];
  if (!chosen || chosen.cinemas.length === 0) return null;
  const firstCinema = chosen.cinemas[0];
  if (!firstCinema) return null;
  return { date: chosen.date, cinemaGroup: firstCinema };
}
