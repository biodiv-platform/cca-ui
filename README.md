# CCA UI

Community Conserved Areas UI

[![code style: prettier](https://img.shields.io/badge/code_style-prettier-ff69b4.svg)](https://github.com/prettier/prettier)
[![typed with TypeScript](https://badgen.net/badge/icon/typescript?icon=typescript&label)](https://www.typescriptlang.org)
[![framework: nextjs](https://badgen.net/badge/framework/next.js)](https://nextjs.org)

## 🔧 Prerequisites

1. Install [Node.js LTS](https://nodejs.org/)
2. Install [pnpm 📦](https://pnpm.io/)

### 📦 Getting Started

```sh
pnpm install
cp src/configs/site-config.example.js src/configs/site-config.js  # setup with appropriate properties
pnpm dev # will start development server on port 3000
```

### 👷 Production Build

```sh
pnpm build
pnpm serve           # will start production server
```

### 📝 Generate TS Interfaces from Swagger UI

For end to end typesafe models this grately reduces chances of typos and amazing autocomplete ✨

```sh
./typegen.sh         # To regenerate modal(s) from microservices endpoints
```

### 🔧 Configuration

Code quality checks are done with `prettier` and `eslint`.

For optional on-the-fly translation of missing CMS/CCA content via the standalone `biodiv-translate` service, configure `TRANSLATION` in `src/configs/site-config.js`:

```js
TRANSLATION: {
  ACTIVE: true,
  URL: "http://127.0.0.1:8000", // biodiv-translate URL (change host/port as needed)
  TIMEOUT_MS: 25000,
  SOURCE_LANGS: ["en", "hi"],
  TARGET_LANGS: ["en", "hi"]
}
```

If `URL` or `TIMEOUT_MS` are omitted, `INDICTRANS_URL` and `INDICTRANS_TIMEOUT_MS` from `.env.local` are still used as fallbacks.

### 📄 License

Apache-2.0 &copy; [Strand Life Sciences](https://github.com/strandls)
