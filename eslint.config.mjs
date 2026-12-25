import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    rules: {
      // Правила для React Compiler, а он здесь не включён. 3D-сцена меняет объекты
      // three.js каждый кадр, а корзина и имя гостя читаются из браузера после загрузки.
      "react-hooks/immutability": "off",
      "react-hooks/set-state-in-effect": "off",
      // Фото уже сжаты скриптом npm run menu, второй раз их обрабатывать незачем.
      "@next/next/no-img-element": "off",
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    ".netlify/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
  ]),
]);

export default eslintConfig;
