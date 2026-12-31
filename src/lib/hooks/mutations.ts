"use client";

import { useMutation, useQueryClient, type QueryKey } from "@tanstack/react-query";
import { getApi } from "@/lib/api";
import type { EventOpsApi } from "@/lib/api/contract";
import type { CheckInResult, EventInput, GoodieInput, GoodieScanInput, GoodieUpdate, IssueInput, Participant, ParticipantInput, Session, StaffInput } from "@/types";
import { keys } from "./queries";

/**
 * Sends a change, then fetches the lists it affects again before calling it done.
 * With `quick` the answer comes back at once and the lists follow, for desks with a queue.
 */
function useChange<Input, Output>(stale: QueryKey[], send: (api: EventOpsApi, input: Input) => Promise<Output>, quick = false) {
  const client = useQueryClient();
  return useMutation({
    // Never sent again by itself: a repeated check-in or issue must be somebody's decision.
    retry: false,
    mutationFn: async (input: Input) => send(await getApi(), input),
    onSettled: () => {
      const fresh = Promise.all(stale.map((queryKey) => client.invalidateQueries({ queryKey })));
      return quick ? undefined : fresh;
    },
  });
}
const about = (eventId: string) => [keys.event(eventId), keys.events];

export const useSaveEvent = (eventId?: string) =>
  useChange(eventId ? about(eventId) : [keys.events], (api, input: EventInput) => (eventId ? api.updateEvent(eventId, input) : api.createEvent(input)));

export const useSaveParticipant = (eventId: string, participantId?: string) =>
  useChange(about(eventId), (api, input: ParticipantInput) =>
    participantId ? api.updateParticipant(eventId, participantId, input) : api.createParticipant(eventId, input),
  );
export const useDeleteParticipant = (eventId: string) => useChange(about(eventId), (api, id: string) => api.deleteParticipant(eventId, id));
export const useImportParticipants = (eventId: string) => useChange(about(eventId), (api, rows: ParticipantInput[]) => api.importParticipants(eventId, rows));

/** `who` is a participant's ID, or the text on a pass. */
type Arrival = { who: string; session?: Session };
/** The answer goes straight into the list on this device, so a search made a moment later already shows them as present. */
function useAttendanceChange(eventId: string, send: (api: EventOpsApi, input: Arrival) => Promise<CheckInResult>) {
  const client = useQueryClient();
  return useChange(
    about(eventId),
    async (api, input: Arrival) => {
      const answer = await send(api, input);
      if (answer.outcome !== "INVALID") {
        client.setQueryData<Participant[]>(keys.participants(eventId), (list) => list?.map((p) => (p.id === answer.participant.id ? answer.participant : p)));
      }
      return answer;
    },
    true,
  );
}
export const useCheckIn = (eventId: string) => useAttendanceChange(eventId, (api, { who, session }) => api.checkIn(eventId, who, session));
export const useScan = (eventId: string) => useAttendanceChange(eventId, (api, { who, session }) => api.scan(eventId, who, session));

export const useCreateGoodie = (eventId: string) => useChange(about(eventId), (api, input: GoodieInput) => api.createGoodie(eventId, input));
export const useUpdateGoodie = (eventId: string, goodieId: string) =>
  useChange(about(eventId), (api, input: GoodieUpdate) => api.updateGoodie(eventId, goodieId, input));
export const useAddStock = (eventId: string, goodieId: string) => useChange(about(eventId), (api, quantity: number) => api.addStock(eventId, goodieId, quantity));
export const useIssueGoodie = (eventId: string) => useChange(about(eventId), (api, input: IssueInput) => api.issueGoodie(eventId, input));
export const useScanGoodie = (eventId: string) => useChange(about(eventId), (api, input: GoodieScanInput) => api.scanGoodie(eventId, input), true);

export const useSaveStaff = (staffId?: string) =>
  useChange([keys.staff, keys.session], (api, input: StaffInput) => (staffId ? api.updateStaff(staffId, input) : api.createStaff(input)));
