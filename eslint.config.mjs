import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const config = [...nextVitals, ...nextTs, {
  // The 3D moves by changing its objects every frame, outside React.
  files: ["src/components/portal/stage/**"], rules: { "react-hooks/immutability": "off" },
}, { ignores: [".next/**", "out/**", "next-env.d.ts"] }];

export default config;
