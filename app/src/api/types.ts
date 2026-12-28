// Copied from rota: app/src/api/types.ts (9eb0544). Changes: none.
export type FetchResponse = {
  ok: boolean;
  status: number;
  headers: { get(name: string): string | null };
  json(): Promise<unknown>;
  text(): Promise<string>;
};

export type FetchLike = (path: string, init?: RequestInit) => Promise<FetchResponse>;

// Mirrored from server/src/providers/tmdb/types.ts
export type CastMember = {
  name: string;
  character: string;
  profileUrl: string | null;
};

export type MovieSummary = {
  id: number;
  title: string;
  overview: string;
  releaseDate: string | null;
  rating: number;
  posterUrl: string | null;
  backdropUrl: string | null;
  genres: string[];
};

export type Movie = MovieSummary & {
  runtimeMinutes: number | null;
  tagline: string;
  cast: CastMember[];
  certification?: string | null;
};

export type MoviePage = {
  page: number;
  totalPages: number;
  results: MovieSummary[];
};

export type MoviesResponse<T> = {
  data: T;
  stale: boolean;
};

// Mirrored from server/src/modules/catalogue/service.ts & types.ts
export type ShowtimeStatus = "scheduled" | "cancelled";

export type ShowtimeItem = {
  id: string;
  startsAt: string;
  screen: string;
  priceCents: number;
  currency: string;
  status: ShowtimeStatus;
};

export type CatalogueMovieSummary = {
  tmdbId: number;
  title: string;
  posterUrl: string | null;
};

export type CinemaSummary = {
  id: string;
  name: string;
  area: string;
};

export type ShowtimeCinemaGroup = {
  cinema: CinemaSummary;
  showtimes: ShowtimeItem[];
};

export type ShowtimeDateGroup = {
  date: string;
  cinemas: ShowtimeCinemaGroup[];
};

export type MovieShowtimesResult = {
  movie: CatalogueMovieSummary;
  from: string;
  days: number;
  dates: ShowtimeDateGroup[];
};

// Mirrored from server/src/modules/catalogue/service.ts (seatMap) and types.ts
export type SeatType = "standard" | "wheelchair";

export type SeatLayoutSeat = {
  id: string;
  rowLabel: string;
  seatNumber: number;
  gridRow: number;
  gridCol: number;
  type: SeatType;
};

export type SeatMapLayout = {
  rows: number;
  cols: number;
  seats: SeatLayoutSeat[];
};

export type SeatMapShowtime = {
  id: string;
  startsAt: string;
  priceCents: number;
  currency: string;
  status: ShowtimeStatus;
  movie: CatalogueMovieSummary;
  cinema: CinemaSummary;
  screen: { id: string; name: string };
};

export type SeatMapResult = {
  showtime: SeatMapShowtime;
  layout: SeatMapLayout;
};

// Mirrored from server/src/modules/holds/service.ts and availability.ts
export type HoldResponse = {
  seatId: string;
  expiresAt: string;
};

export type MyHold = {
  seatId: string;
  expiresAt: string;
};

export type AvailabilityResult = {
  showtimeId: string;
  soldSeatIds: string[];
  heldSeatIds: string[];
  myHolds: MyHold[];
  pollAfterMs: number;
  serverTime: string;
};

// Mirrored from server/src/modules/waitingRoom/types.ts
export type WaitingRoomAdmitted = {
  status: "admitted";
  admittedUntil: string;
};

export type WaitingRoomQueued = {
  status: "queued";
  position: number;
  estimatedWaitSeconds: number;
  pollAfterSeconds: number;
};

export type WaitingRoomNotInQueue = {
  status: "not_in_queue";
};

export type WaitingRoomView = WaitingRoomAdmitted | WaitingRoomQueued | WaitingRoomNotInQueue;
