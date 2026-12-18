// @ts-nocheck
import { createMedia } from "../../media/universal/media.js";

/** Camera-only facade over the shared media ports. The host still supplies the port. */
export function createCamera(options = {}) {
  const media = createMedia(options);
  return Object.freeze({
    supports: (name) => media.supports(name),
    capture: (action) => media.camera.capture(action),
    dispose: () => media.dispose(),
  });
}
