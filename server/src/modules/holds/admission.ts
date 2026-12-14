import type { AdmissionChecker } from "./types.js";

export function createAllowAllAdmissionChecker(): AdmissionChecker {
  return {
    async check() {
      return { admitted: true };
    },
  };
}
