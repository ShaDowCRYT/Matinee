// Copied from rota: app/src/api/types.ts (9eb0544). Changes: none.
export type FetchResponse = {
  ok: boolean;
  status: number;
  headers: { get(name: string): string | null };
  json(): Promise<unknown>;
  text(): Promise<string>;
};

export type FetchLike = (path: string, init?: RequestInit) => Promise<FetchResponse>;
