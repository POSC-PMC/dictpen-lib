import type { MediaInteraction, MediaOptions, MediaPhoto } from '../../media/universal/media.js'
export interface Camera {
  supports(name:string):boolean
  capture(action:MediaInteraction):Promise<MediaPhoto>
  dispose():Promise<void>
}
export declare function createCamera(options?:MediaOptions):Camera
