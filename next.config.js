const nextTranslate = require("next-translate-plugin");

let remotePatterns = [];
try {
  const { SITE } = require("./src/configs/site-config");
  if (SITE?.URL) {
    const siteUrl = new URL(SITE.URL);
    const mainDomain = siteUrl.hostname;
    remotePatterns = [
      { protocol: siteUrl.protocol.replace(":", ""), hostname: mainDomain, pathname: "/**" },
      { protocol: "https", hostname: `*.${mainDomain}`, pathname: "/**" }
    ];
  }
} catch {
  // site-config.js may not exist yet before setup
}

module.exports = nextTranslate(
  {
    compress: true,
    compiler: {
      removeConsole: process.env.NODE_ENV === "production" ? { exclude: ["error", "warn"] } : false
    },
    experimental: {
      optimizePackageImports: [
        "@chakra-ui/react",
        "react-icons",
        "d3-scale",
        "d3-array",
        "d3-shape",
        "d3-selection",
        "d3-axis",
        "d3-scale-chromatic"
      ],
      nextScriptWorkers: false
    },
    images: {
      dangerouslyAllowLocalIP: true,
      remotePatterns
    }
  },
  { turbopack: true }
);
