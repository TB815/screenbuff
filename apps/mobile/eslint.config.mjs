import base from "../../eslint.config.mjs";

export default [
  ...base,
  { ignores: ["expo-env.d.ts", "android/**", "ios/**"] },
  {
    // Metro reads its config as an old-style Node (CommonJS) file.
    files: ["metro.config.js"],
    languageOptions: {
      sourceType: "commonjs",
      globals: { require: "readonly", module: "writable", __dirname: "readonly" },
    },
    rules: { "@typescript-eslint/no-require-imports": "off" },
  },
  {
    // Runs inside Maestro's JavaScript engine, which provides these globals.
    files: [".maestro/**/*.js"],
    languageOptions: {
      globals: {
        http: "readonly",
        json: "readonly",
        output: "writable",
        EMAIL: "readonly",
        MAILPIT_URL: "readonly",
      },
    },
  },
];
