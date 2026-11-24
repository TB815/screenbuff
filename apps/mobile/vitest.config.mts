import { defineConfig } from "vitest/config";

// Unit tests only; the on-device flows in .maestro/ run with Maestro on an Android emulator.
export default defineConfig({
  test: { include: ["lib/**/*.test.ts"] },
});
