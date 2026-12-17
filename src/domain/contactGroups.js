// Shown, hidden or not researched: computed from a contact and the game profiles, never stored. Pure.

const NONE = { group: null, reason: "" };

/** `{group, reason}`: a fit or `special` is always `shown`; an event has no group. */
export function groupOf(contact, profiles = []) {
  if (contact.event) return NONE;
  if ((contact.fit ?? []).length || String(contact.special ?? "").trim()) return { group: "shown", reason: "" };
  const own = new Set([...(contact.scales ?? []), ...(contact.games ?? []).flatMap(g => g.scales ?? [])]);
  if (!own.size && !(contact.games ?? []).length) return { group: "unresearched", reason: "" };
  const ours = new Set(profiles.flatMap(p => p.scale ?? []));
  if (own.size && ours.size && ![...own].some(s => ours.has(s))) return { group: "hidden", reason: `covers only ${[...own].join(", ")}` };
  const channels = contact.channels ?? [];
  if (channels.length && channels.every(c => c.dead)) return { group: "hidden", reason: "every channel is dead" };
  return { group: "shown", reason: "" };
}

/** The contact with `group` and `groupReason` added. */
export function withGroup(contact, profiles) {
  const { group, reason } = groupOf(contact, profiles);
  return { ...contact, group, groupReason: reason };
}

/** Keeps a grouped contact by the filter: hidden people only with `hidden` (only them) or `all`; `unresearched` keeps only those. */
export function groupKeeps(filter = {}) {
  return c => (filter.unresearched ? c.group === "unresearched" : filter.hidden ? c.group === "hidden" : filter.all || c.group !== "hidden");
}
