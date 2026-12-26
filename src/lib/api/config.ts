const chosen = process.env.NEXT_PUBLIC_API_MODE;

/** Unset means mock in development and live in production, so mock data is never deployed by accident. */
export const isMock = chosen === "mock" || (chosen !== "live" && process.env.NODE_ENV !== "production");
export const apiBaseUrl = (process.env.NEXT_PUBLIC_API_BASE_URL ?? "").replace(/\/$/, "");
