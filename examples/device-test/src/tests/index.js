import { framework } from "./framework";
import { querystringTests } from "./querystring";
import { bufferTests } from "./buffer";
import { helloWorldTests } from "./helloworld";
import { osTests } from "./os";

export const suites = [framework, querystringTests, bufferTests, osTests, helloWorldTests];
