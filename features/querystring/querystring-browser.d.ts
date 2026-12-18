declare module "querystring-browser" {
  type Primitive = string | number | boolean | null | undefined;
  type Input = Record<string, Primitive | readonly Primitive[]>;
  type Parsed = Record<string, string | string[]>;

  const querystring: {
    parse(value: string, separator?: string | null, equals?: string | null, options?: { maxKeys?: number; decodeURIComponent?: (value: string) => string }): Parsed;
    stringify(value: Input, separator?: string | null, equals?: string | null, options?: { encodeURIComponent?: (value: string) => string }): string;
    escape(value: string): string;
    unescape(value: string): string;
  };
  export default querystring;
}
