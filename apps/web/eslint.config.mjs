import base from "../../eslint.config.mjs";

export default [...base, { ignores: ["next-env.d.ts", "playwright-report/**", "test-results/**"] }];
