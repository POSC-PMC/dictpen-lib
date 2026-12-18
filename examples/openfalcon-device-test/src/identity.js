// The SDK build writes its --appid override to this staging package.json before
// bundling. Use the same identity as the installed manifest, never the top app.
import packageInfo from '../package.json'
export default packageInfo
