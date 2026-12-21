import tseslint from "typescript-eslint";

export default [
  { ignores: ["dist", "tests"] },
  ...tseslint.configs.recommended,
];
