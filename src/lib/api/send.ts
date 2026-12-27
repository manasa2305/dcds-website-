import { ApiError } from "./errors";

/**
 * A connection that has gone quiet never fails by itself, so everything has a limit after which the page says so.
 * The server works on a change for a minute at most, and gets the chance to answer. At a desk with a queue nobody waits
 * that long, and sending a check-in or an issue again never counts it twice.
 */
export const LIMIT = { read: 20_000, desk: 20_000, change: 75_000, file: 300_000 } as const;

const unreachable = "Couldn't reach the server. Check the connection and try again.";

/** The answer and what was in it, or why there is none. `json` is undefined for an answer that isn't JSON. */
export async function send(url: string, init: RequestInit, limit: number): Promise<{ response: Response; json: unknown }> {
  const signal = AbortSignal.timeout(limit);
  try {
    const response = await fetch(url, { ...init, signal });
    const text = await response.text();
    let json: unknown;
    try {
      json = JSON.parse(text);
    } catch {}
    return { response, json };
  } catch {
    // The server may have saved a change whose answer never arrived.
    const changing = init.method !== undefined && init.method !== "GET";
    throw new ApiError("NETWORK", !signal.aborted ? unreachable : changing ? slowChange : "The connection is too slow or was lost. Try again.");
  }
}

export const slowChange = "No answer came back in time. It may have been saved, so check before you try again.";

/** For Supabase's own client, which would otherwise wait without end. */
export const fetchWithLimit: typeof fetch = (input, init) => {
  const limit = AbortSignal.timeout(LIMIT.read);
  return fetch(input, { ...init, signal: init?.signal ? AbortSignal.any([init.signal, limit]) : limit });
};
