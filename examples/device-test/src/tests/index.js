import { framework } from "./framework";
import { native } from "./native";
import { querystringTests } from "./querystring";
import { bufferTests } from "./buffer";

export const suites = [framework, native, querystringTests, bufferTests];
