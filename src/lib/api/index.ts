import { isMock } from "./config";
import type { EventOpsApi } from "./contract";

/** Loaded on demand, so in live mode the browser never downloads the mock records. */
export const getApi = (): Promise<EventOpsApi> =>
  isMock ? import("./mock/adapter").then((m) => m.mockApi) : import("./http").then((m) => m.httpApi);

export { isMock } from "./config";
export { ApiError, messageOf } from "./errors";
