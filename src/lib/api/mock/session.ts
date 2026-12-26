/** Which demo person is signed in, for this browser tab only. */
const KEY = "eventops-mock-user";

export type MockUserId = "mock-admin" | "mock-staff-1";

export const mockSession = {
  get: () => sessionStorage.getItem(KEY),
  start: (id: MockUserId) => sessionStorage.setItem(KEY, id),
  end: () => sessionStorage.removeItem(KEY),
};
