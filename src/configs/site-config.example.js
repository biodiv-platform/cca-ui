const SITE_CONFIG_EXAMPLE = {
  TEMPLATE: {
    MAIN: "master"
  },
  LANG: {
    DEFAULT: "en",
    DEFAULT_ID: 205,
    LIST: {
      en: {
        I: "english",
        ID: 205,
        NAME: "English"
      },
      hi: {
        I: "hindi",
        ID: 259,
        NAME: "हिंदी"
      }
    },
    SWITCHER: true
  },
  SITE: {
    API_ENDPOINT: "http://localhost:8010/proxy/",
    API_ENDPOINT_SSR: "http://localhost:8010/proxy/",
    ICON: "/logo.svg",
    TITLE: {
      en: "Community Conserved Areas",
      hi: "समुदाय संरक्षित क्षेत्र"
    },
    URL: "http://localhost:3000"
  },
  TOKENS: {
    GMAP: "X",
    RECAPTCHA: "X",
    OAUTH_GOOGLE: "x.apps.googleusercontent.com"
  },
  REGISTER: {
    MOBILE: true
  },
  MAP: {
    CENTER: {
      latitude: 22.0,
      longitude: 79.1,
      zoom: -0.28
    },
    COUNTRY: "IN"
  },
  PAGES: {
    ABOUT: {
      en: "/page/show/x",
      hi: "/page/show/x"
    },
    DONATE: {
      en: "/page/show/x",
      hi: "/page/show/x"
    },
    PARTICIPATE_ID: {
      en: 1,
      hi: 1
    },
    NAVBAR_ID: [5965]
  },
  FOOTER: {
    FACEBOOK: "https://www.facebook.com/x",
    GITHUB: "https://github.com/biodiv-platform?q=cca",
    INSTAGRAM: "https://www.instagram.com/x",
    MAIL: "mailto:user@example.com",
    YOUTUBE: "https://youtube.com/x",
    PARENT_PAGE_ID: {
      en: 0,
      hi: 0
    }
  },
  CCA: {
    TITLE_FIELD_IDS: ["1"],
    FEATURED_IDS: [1, 2, 3, 4]
  },
  USERGROUP: {
    ACTIVE: true
  },
  TRANSLATION: {
    ACTIVE: true,
    URL: "http://127.0.0.1:8000", // biodiv-translate URL (change host/port as needed)
    TIMEOUT_MS: 25000,
    SOURCE_LANGS: ["en", "hi"],
    TARGET_LANGS: ["en", "hi"]
  }
};

module.exports = SITE_CONFIG_EXAMPLE;
