import { TOKEN } from "@static/constants";
import { stringifySetCookie } from "cookie";

export default function handler(req, res) {
  res.setHeader(
    "set-cookie",
    stringifySetCookie({
      name: TOKEN.BATOKEN,
      value: req.query.t,
      maxAge: 60 * 60 * 24 * 7, // 1 Week
      path: "/"
    })
  );

  res.redirect(302, req.query.u);

  res.end();
}
