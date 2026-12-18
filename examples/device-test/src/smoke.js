export function configureViewport(app, core) {
  const device = core.device.info();
  if (device.width !== null) app.setViewPort(device.width);
  return device;
}

export function runDeviceTest(core, helloWorld) {
  const device = core.device.info();
  try {
    const status = helloWorld();
    if (typeof status !== "string" || !/^helloworld target: \S+$/.test(status)) {
      throw new Error("Invalid native hello reply");
    }
    return { device, status, ok: true };
  } catch (error) {
    return { device, status: "Error: " + String(error), ok: false };
  }
}
