import { makeId, snapshotActiveGroup } from "./state.js";
import { normalizeName } from "./validation.js";

function assertUniqueName(name, groups, excludedId = null) {
  if (groups.some((group) => group.id !== excludedId
    && group.name.toLocaleLowerCase() === name.toLocaleLowerCase())) {
    throw new Error("A group with that name already exists.");
  }
}

function activateGroup(state, group) {
  return {
    ...state,
    version: 4,
    activeGroupId: group.id,
    group: { id: group.id, name: group.name, members: group.members },
    expenses: group.expenses,
    recurringRules: group.recurringRules,
  };
}

export function createGroup(state, value) {
  const name = normalizeName(value, "Group name");
  const snapshot = snapshotActiveGroup(state);
  assertUniqueName(name, snapshot.groups);
  const group = {
    id: makeId(),
    name,
    members: [],
    expenses: [],
    recurringRules: [],
  };
  return activateGroup({ ...snapshot, groups: [...snapshot.groups, group] }, group);
}

export function switchGroup(state, groupId) {
  const snapshot = snapshotActiveGroup(state);
  const group = snapshot.groups.find((item) => item.id === groupId);
  if (!group) throw new Error("That group is no longer available.");
  return activateGroup(snapshot, group);
}

