import querystring from "querystring-browser";

export const parse = querystring.parse;
export const decode = parse;
export const stringify = querystring.stringify;
export const encode = stringify;
export const escape = querystring.escape;
export const unescape = querystring.unescape;

export default querystring;
