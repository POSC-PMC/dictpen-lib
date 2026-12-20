// identity must be the package.json generated for this application's staging.
// Never fall back to the example AppID: --appid may intentionally override it.
export function requestExit(falcon, identity) {
  const appid = identity && identity.appid
  if (typeof appid !== 'string' || !/^[0-9]{10,20}$/.test(appid)) throw new Error('Current application identity unavailable')
  if (!falcon || typeof falcon.closeApp !== 'function') throw new Error('Application close unavailable')
  falcon.closeApp(appid)
}
