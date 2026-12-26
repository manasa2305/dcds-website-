import { useSyncExternalStore } from "react";

const never = () => () => {};
/** False until the page's code is running in the browser, so nobody can press a button too early. */
export const useReady = () => useSyncExternalStore(never, () => true, () => false);
