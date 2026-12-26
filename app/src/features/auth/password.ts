export const MIN_PASSWORD_LENGTH = 10;
export const MAX_PASSWORD_LENGTH = 128;

export const passwordHint = `Use at least ${MIN_PASSWORD_LENGTH} characters. A phrase of a few unrelated words works well.`;
export const passwordTooShortError = `Use at least ${MIN_PASSWORD_LENGTH} characters.`;

export function isPasswordLengthValid(password: string): boolean {
  return password.length >= MIN_PASSWORD_LENGTH && password.length <= MAX_PASSWORD_LENGTH;
}
