import queryString, { ParseOptions } from "query-string";

// extends existing `query-string` package and sets below option by default

const DEFAULT_OPTIONS: ParseOptions = {
  arrayFormat: "none",
  parseNumbers: true,
  parseBooleans: true
};

export const stringify = (object) => queryString.stringify(object, DEFAULT_OPTIONS);

export const parse = (object, arrayFields?: string[]) => {
  const parsed = queryString.parse(object, DEFAULT_OPTIONS);

  // forces keys inside arrayFields to be parsed as array
  if (arrayFields) {
    return Object.fromEntries(
      Object.entries(parsed).map(([key, value]) => [
        key,
        arrayFields.includes(key) ? (Array.isArray(value) ? value : [value]) : value
      ])
    );
  }

  return parsed;
};

export const parseUrl = (object) => queryString.parseUrl(object, DEFAULT_OPTIONS);
