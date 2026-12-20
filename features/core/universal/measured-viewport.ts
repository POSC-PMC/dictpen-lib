import { createViewport } from "./core.js";
import { SDKError } from "./errors.js";

export interface SurfaceLayout {
  source: "canvas-layout" | "renderer-layout";
  width: number;
  height: number;
}
export type MeasuredViewport = Readonly<ReturnType<typeof createViewport> & SurfaceLayout>;
const measured = new WeakSet<object>();
export const isMeasuredViewport = (value: unknown) =>
  value !== null && typeof value === "object" && measured.has(value);

/** The port must return observed layout units, not a requested canvas buffer size. No DOM/global discovery. */
export function measureViewport(options: {
  measure: () => SurfaceLayout | Promise<SurfaceLayout>;
  designWidth: number;
  designHeight: number;
  timeoutMs?: number;
  rawMatrix?: number[];
}) {
  const dimension = (n: unknown): n is number =>
    typeof n === "number" && Number.isInteger(n) && n > 0 && n <= 32768;
  if (
    !options ||
    typeof options.measure !== "function" ||
    !dimension(options.designWidth) ||
    !dimension(options.designHeight) ||
    !Number.isInteger(options.timeoutMs ?? 2000) ||
    (options.timeoutMs ?? 2000) < 1 ||
    (options.timeoutMs ?? 2000) > 120000
  )
    throw new SDKError("EINVAL", "Invalid viewport measurement configuration");
  const { measure, designWidth, designHeight, rawMatrix } = options;
  let done = false,
    cancel = () => {},
    activeLayout: MeasuredViewport | undefined;
  const result = new Promise<MeasuredViewport>((resolve, reject) => {
    const timer = setTimeout(
      () => finish(reject, new SDKError("ETIMEDOUT", "Viewport measurement timed out")),
      options.timeoutMs ?? 2000,
    );
    function finish(fn: (value: any) => void, value: any) {
      if (done) return;
      done = true;
      clearTimeout(timer);
      fn(value);
    }
    cancel = () => {
      if (activeLayout) measured.delete(activeLayout);
      finish(reject, new SDKError("ECANCELLED", "Viewport measurement cancelled"));
    };
    Promise.resolve()
      .then(() => (done ? undefined : measure()))
      .then((sample) => {
        if (done) return;
        if (
          !sample ||
          !["canvas-layout", "renderer-layout"].includes(sample.source) ||
          !dimension(sample.width) ||
          !dimension(sample.height)
        )
          throw new SDKError("EINTEGRITY", "Expected observed render layout");
        const layout = Object.freeze({
          ...createViewport({
            width: sample.width,
            height: sample.height,
            designWidth,
            designHeight,
            rawMatrix,
          }),
          source: sample.source,
          width: sample.width,
          height: sample.height,
        });
        activeLayout = layout;
        measured.add(layout);
        finish(resolve, layout);
      })
      .catch((error) =>
        finish(
          reject,
          error instanceof SDKError ? error : new SDKError("EIO", "Viewport measurement failed"),
        ),
      );
  });
  return { result, cancel: () => cancel() };
}
