export interface WaitingRoomStoreRedis {
  eval(script: string, keys: readonly string[], args: readonly (string | number)[]): Promise<unknown>;
  zscore(key: string, member: string): Promise<string | null>;
}
