import type { Participant } from "@/types";

/** Every word typed must appear in the name, pass number, registration number, email or phone. */
export function matchParticipants(people: Participant[], query: string): Participant[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return people;
  return people.filter((p) => {
    const text = `${p.name} ${p.code} ${p.registrationNumber} ${p.email} ${p.phone}`.toLowerCase();
    return words.every((word) => text.includes(word));
  });
}
