import { Role } from "@interfaces/custom";
import { TOKEN } from "@static/constants";
import { AUTHWALL } from "@static/events";
import B64URL from "base64-url";
import { parseCookie, stringifySetCookie } from "cookie";
import JWTDecode from "jwt-decode";
import { emit } from "react-gbus";

const getHostFromCtx = (ctx?): string => {
  if (typeof window !== "undefined") {
    return window.location.hostname.toLowerCase();
  }
  const rawHost = ctx?.req?.headers?.["x-forwarded-host"] || ctx?.req?.headers?.["host"] || "";
  const firstHost = (Array.isArray(rawHost) ? rawHost[0] : rawHost).split(",")[0].trim();
  return firstHost.replace(/:\d+$/, "").toLowerCase();
};

const isIpOrLocalhost = (hostname: string): boolean => {
  if (!hostname || hostname === "localhost") return true;
  return /^(\d{1,3}\.){3}\d{1,3}$/.test(hostname) || hostname.includes(":");
};

/**
 * Extracts base domain name from current host (returns undefined for localhost/IPs so cookies stay host-only)
 */
const getDomain = (ctx?): string | undefined => {
  const hostname = getHostFromCtx(ctx);
  if (isIpOrLocalhost(hostname)) {
    return undefined;
  }

  const domainRegex = /[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.(?:[a-z]{2,3}\.)?[a-z]{2,}$/i;
  const hostMatched = hostname.match(domainRegex);
  return hostMatched ? hostMatched[0] : hostname;
};

const getCookieDomainsToClear = (ctx?): Array<string | undefined> => {
  const hostname = getHostFromCtx(ctx);
  const baseDomain = getDomain(ctx);
  const candidates = [undefined, baseDomain, hostname || undefined];
  return Array.from(new Set(candidates));
};

const setCookie = (ctx, name: string, value: string, opts: any) => {
  const serialized = stringifySetCookie({ name, value, ...opts });

  if (ctx?.res) {
    if (!ctx.res.headersSent) {
      const existing = ctx.res.getHeader("Set-Cookie");
      const existingArr = existing ? (Array.isArray(existing) ? existing : [existing]) : [];
      ctx.res.setHeader("Set-Cookie", [...existingArr, serialized]);
    }
    return;
  }

  if (typeof document !== "undefined") {
    document.cookie = serialized;
  }
};

const destroyCookie = (ctx, name: string, opts: any) => {
  setCookie(ctx, name, "", { ...opts, maxAge: 0, expires: new Date(0) });
};

const destroyAuthCookies = (ctx?) => {
  for (const domain of getCookieDomainsToClear(ctx)) {
    const opts = domain ? { path: "/", domain } : { path: "/" };
    destroyCookie(ctx, TOKEN.BATOKEN, opts);
    destroyCookie(ctx, TOKEN.BRTOKEN, opts);
  }
};

const parseCookies = (ctx?): Record<string, string> => {
  const header = ctx?.req
    ? ctx.req.headers?.cookie || ""
    : typeof document !== "undefined"
      ? document.cookie || ""
      : "";
  return parseCookie(header) as Record<string, string>;
};

export const getClientCookies = (): Record<string, string> => {
  const header = typeof document !== "undefined" ? document.cookie || "" : "";
  return parseCookie(header) as Record<string, string>;
};

export const setClientCookie = (name: string, value: string, opts: any = {}) => {
  document.cookie = stringifySetCookie({ name, value, ...opts });
};

const isHttpsRequest = (ctx?): boolean => {
  if (typeof window !== "undefined") {
    return window.location.protocol === "https:";
  }
  const proto = ctx?.req?.headers?.["x-forwarded-proto"];
  if (proto) {
    return String(proto).split(",")[0].trim().toLowerCase() === "https";
  }
  return Boolean(ctx?.req?.socket?.encrypted);
};

// sets/re-sets cookies on development mode
export const setCookies = (tokens, ctx?) => {
  const accessToken = tokens?.access_token || tokens?.accessToken;
  const refreshToken = tokens?.refresh_token || tokens?.refreshToken;
  if (!accessToken) {
    return;
  }

  const domain = getDomain(ctx);
  const cookieOpts: Record<string, any> = {
    maxAge: 60 * 60 * 24 * 7, // 1 Week
    path: "/",
    sameSite: "lax",
    ...(domain ? { domain } : {}),
    ...(isHttpsRequest(ctx) ? { secure: true } : {})
  };

  destroyAuthCookies(ctx);
  setCookie(ctx, TOKEN.BATOKEN, accessToken, cookieOpts);
  if (refreshToken) {
    setCookie(ctx, TOKEN.BRTOKEN, refreshToken, cookieOpts);
  }
};

export const removeCookies = () => {
  destroyAuthCookies();
};

export const forwardRedirect = async (forward?) => {
  window.location.assign(B64URL.decode(forward || "Lw"));
};

export const getParsedUser = (ctx?) => {
  const cookies = parseCookies(ctx);
  const accessToken = cookies?.[TOKEN.BATOKEN];
  const refreshToken = cookies?.[TOKEN.BRTOKEN];

  if (accessToken) {
    const decoded: any = JWTDecode(accessToken);
    return {
      ...decoded,
      id: parseInt(decoded.id),
      accessToken,
      refreshToken
    };
  }

  return {};
};

export const isTokenExpired = (exp) => {
  const currentTime = Date.now() / 1000;
  return exp ? exp < currentTime : true;
};

export const hasAccess = (allowedRoles: Role[], ctx?) => {
  const u = getParsedUser(ctx);

  if (allowedRoles.includes(Role.Any)) {
    return true;
  }

  for (const allowedRole of allowedRoles) {
    if (u?.roles?.includes(allowedRole)) {
      return true;
    }
  }
  return false;
};

/**
 * 🌈 On the spot authorization wrapped in a one magical promise
 *
 * @returns {Promise<Record<string, unknown>>}
 */
export const waitForAuth = (): Promise<Record<string, unknown>> => {
  return new Promise((resolve: any, reject) => {
    const u = getParsedUser();
    u?.id ? resolve() : emit(AUTHWALL.INIT, { resolve, reject });
  });
};

export const adminOrAuthor = (authorId, ctx?) => {
  const u = getParsedUser(ctx);
  return u?.id === Number(authorId) || hasAccess([Role.Admin], ctx);
};

/**
 * returns success if user is admin or datacurator or owner of that `data`
 *
 * @param {*} authorId
 * @param {*} [ctx]
 * @return {*}
 */
export const canEditData = (authorId, ctx?) => {
  const u = getParsedUser(ctx);
  const userIds = authorId.filter((o) => o).map((o) => Number(o));

  return userIds.includes(u?.id) || hasAccess([Role.Admin, Role.DataCurator], ctx);
};
