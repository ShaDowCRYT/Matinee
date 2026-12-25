// Copied from rota: app/src/test/expoConstantsStub.ts (9eb0544). Changes: stub expo-secure-store for Node tests.
const values = new Map<string, string>();

export async function getItemAsync(key: string): Promise<string | null> {
  return values.get(key) ?? null;
}

export async function setItemAsync(key: string, value: string): Promise<void> {
  values.set(key, value);
}

export async function deleteItemAsync(key: string): Promise<void> {
  values.delete(key);
}
