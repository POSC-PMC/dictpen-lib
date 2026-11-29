/** 示意当前用户动作；不是授权凭据。授权由受信任的宿主同步核验。 */
export interface MediaInteraction { readonly userGesture: true }
export type MediaPermission = 'camera' | 'microphone' | 'scan-text' | 'clipboard-read' | 'audio-output'
export type Tone = 'notice' | 'confirm' | 'error'
export type AudioOutput = 'speaker' | 'headphones'
export type AudioState = 'start' | 'pause' | 'resume' | 'finish' | 'stop' | 'error'
export type RecordingFormat = 'wav' | 'mp3' | 'aac'
export interface RecordingFile { fileName: string; format: RecordingFormat }
export interface RecordingOptions extends RecordingFile { maxDurationMs?: number }
export interface MediaPhoto { bytes: Uint8Array; mimeType: 'image/jpeg' | 'image/png' }
export interface MediaCancelSignal { readonly cancelled: boolean; onCancel(fn: () => void): void }
export interface KeyboardOptions {
  initialText?: string; placeholder?: string; maxLength?: number; timeoutMs?: number
  keyboardType?: 'text' | 'chinese' | 'english' | 'symbols' | 'number'
}
export type KeyboardResult = {status:'confirmed';text:string} | {status:'cancelled'}
export interface KeyboardSession { readonly result: Promise<KeyboardResult>; close(): void; destroy(): void }
export interface AudioPlayback { pause(): Promise<void>; resume(): Promise<void>; close(): Promise<void> }
export interface VideoOptions { x:number; y:number; width:number; height:number; decoder?:0|1|2; loop?:boolean }
export interface VideoPlayback { start():Promise<void>; pause():Promise<void>; close():Promise<void> }
export interface RecordingSession { stop():Promise<RecordingFile>; cancel():Promise<void> }
export interface BatteryStatus { percent:number; charging:boolean }
export interface WifiChange { type:'wifi'; online:boolean }
export type MediaUnsubscribe = () => void
export type MediaMethod = 'keyboard.open' | 'keyboard.close' | 'keyboard.destroy' | 'scanner.subscribe' | 'camera.capture' | 'audio.play' |
  'audio.onState' | 'audio.pause' | 'audio.resume' | 'audio.close' | 'audio.setOutput' | 'video.open' | 'video.start' | 'video.pause' | 'video.close' |
  'recorder.start' | 'recorder.stop' | 'recorder.cancel' | 'clipboard.readText' | 'clipboard.writeText' | 'tones.play' | 'battery.get' |
  'battery.onLow' | 'network.onChange'

type MaybePromise<T> = T | PromiseLike<T>
type EditEvent = (...args:unknown[]) => void
type Status = MaybePromise<number>
interface FalconPublish {
  on(name:string, callback:(data:unknown)=>void): number
  off(token:number):void
}
interface FalconRect {
  filename:string; decoder:0|1|2; loop:0|1; pos_x:number; pos_y:number; pos_w:number; pos_h:number
}
/** 机型集成代码传入已确认存在的对象实例。部分实现合法；缺的方法单独返回 ENOTSUP。 */
export interface MediaBindings {
  global?: Partial<{
    startTextEdit(configJson:string):string|void|null; closeTextEdit():void
    textEditFinished: Partial<{on(handler:EditEvent):void;off(handler:EditEvent):void}>
  }>
  /** 只有已确认支持 NumberPreferred 的固件可置 true。 */
  numberKeyboard?:boolean
  smta?:Partial<FalconPublish & {play(source:string,type:0|1,resume?:0|1):Status;stop():Status;pause():Status;resume():Status}>
  mppAudio?:Partial<{open():Status;play(options:{filename:string;flag:1}):Status;close():Status}>
  mplayer?:Partial<{open(options:FalconRect):Status;start():Status;pause():Status;close():Status}>
  power?:Partial<FalconPublish & { getInfo():MaybePromise<{batteryPercent:number;isCharging:boolean}> }>
  wifi?:Partial<FalconPublish>
}
/** 自定义端口，不是 Falcon native 名。只有满足隐私、生命周期及文件边界的实现才可注入。 */
export interface MediaPorts {
  camera?:Partial<{capture(signal:MediaCancelSignal):MaybePromise<MediaPhoto>}>
  scanner?:Partial<{onText(handler:(text:string)=>void):void;offText(handler:(text:string)=>void):void}>
  recorder?:Partial<{
    formats:readonly RecordingFormat[]
    start(options:Required<RecordingOptions>):MaybePromise<void>
    stop():MaybePromise<RecordingFile>
    /** 必须能取消尚未完成的 start，并丢弃未提交数据。 */
    cancel():MaybePromise<void>
  }>
  clipboard?:Partial<{readText():MaybePromise<string>;writeText(text:string):MaybePromise<void>}>
  audio?:Partial<{setOutput(value:AudioOutput):MaybePromise<void>}>
}
export interface MediaOptions {
  bindings?:MediaBindings; ports?:MediaPorts
  falcon?:Partial<{on(name:'textEditFinished',fn:EditEvent):void;off(name:'textEditFinished',fn:EditEvent):void}>
  /** 本次前台动作及该用途均已得到用户同意时才返回 true；不得恒真或缓存同意。 */
  authorize?:(permission:MediaPermission, interaction:MediaInteraction)=>boolean
  tones?:Partial<Record<Tone,string>>
  operationTimeoutMs?:number
}
export interface Media {
  supports(name:string):boolean
  keyboard:{open(options:KeyboardOptions|undefined,action:MediaInteraction):KeyboardSession}
  scanner:{subscribe(listener:(text:string)=>void,action:MediaInteraction):MediaUnsubscribe}
  camera:{capture(action:MediaInteraction):Promise<MediaPhoto>}
  audio:{play(source:string):Promise<AudioPlayback>;onState(listener:(state:AudioState)=>void):MediaUnsubscribe;setOutput(output:AudioOutput,action:MediaInteraction):Promise<void>}
  video:{open(source:string,options:VideoOptions):Promise<VideoPlayback>}
  recorder:{start(options:RecordingOptions,action:MediaInteraction):Promise<RecordingSession>}
  clipboard:{readText(action:MediaInteraction):Promise<string>;writeText(text:string):Promise<void>}
  tones:{play(kind:Tone):Promise<AudioPlayback>}
  battery:{get():Promise<BatteryStatus>;onLow(listener:(state:{percent:number})=>void):MediaUnsubscribe}
  network:{onChange(listener:(status:WifiChange)=>void):MediaUnsubscribe}
  /** 立即封闭作用域；Promise 在已启动的宿主资源释放完毕后结算。 */
  dispose():Promise<void>
}
export declare function createMedia(options?:MediaOptions):Media
