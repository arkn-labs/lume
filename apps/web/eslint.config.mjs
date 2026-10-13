import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";
import tseslint from "typescript-eslint";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {files:['src/**/*.ts','src/**/*.tsx'],rules:{'no-restricted-syntax':['error',
    {selector:"ImportDeclaration[source.value=/research-document-service/] ImportSpecifier[imported.name='processNextResearchDocumentRun']",message:'A entrada de execução documental pertence somente ao worker Node e aos harnesses de teste.'},
    {selector:"ImportExpression[source.value=/research-document-service/]",message:'Importe somente as operações públicas de Pesquisa; o executor não pode entrar em adaptadores HTTP.'},
  ]}},

  {
    files: ["src/**/*.ts", "src/**/*.tsx", "scripts/**/*.ts", "tests/**/*.ts", "e2e/**/*.ts", "e2e.config.ts"],
    languageOptions: {
      parser: tseslint.parser,
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
    },
    plugins: { "@typescript-eslint": tseslint.plugin },
    rules: {

      "@typescript-eslint/no-floating-promises": ["error", {
        allowForKnownSafeCalls: [{ from: "package", name: ["test", "describe", "it"], package: "node:test" }],
      }],
      "@typescript-eslint/await-thenable": "error",

      "@typescript-eslint/no-misused-promises": ["error", { checksVoidReturn: false }],
    },
  },

  globalIgnores([

    ".next/**",
    ".next-research-qa/**",
    ".next-verify/**",
    ".next-agent-verify/**",
    "out/**",
    "build/**",
    "next-env.d.ts",

    "dist/**",
    ".vinext/**",
    ".wrangler/**",

    ".data/**",
    ".e2e/**",
    "playwright-report/**",
    "test-results/**",
  ]),
]);

export default eslintConfig;
