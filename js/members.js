import { normalizeName } from "./validation.js";
import { makeId } from "./state.js";

function ensureUniqueName(name, members, excludedId = null) {
  if (members.some((member) => member.id !== excludedId && member.name.toLocaleLowerCase() === name.toLocaleLowerCase())) {
    throw new Error("A person with that name is already in this group.");
  }
}

export function addMember(state, value) {
  const name = normalizeName(value, "Name");
  ensureUniqueName(name, state.group.members);
  return {
    ...state,
    group: { ...state.group, members: [...state.group.members, { id: makeId(), name }] },
  };
}

export function updateMember(state, memberId, value) {
  const member = state.group.members.find((item) => item.id === memberId);
  if (!member) throw new Error("That person is no longer in this group.");
  const name = normalizeName(value, "Name");
  ensureUniqueName(name, state.group.members, memberId);
  return {
    ...state,
    group: {
      ...state.group,
      members: state.group.members.map((item) => item.id === memberId ? { ...item, name } : item),
    },
  };
}

export function deleteMember(state, memberId) {
  const member = state.group.members.find((item) => item.id === memberId);
  if (!member) throw new Error("That person is no longer in this group.");
  const referencedByExpense = state.expenses.some((expense) => (
    expense.paidBy === memberId || expense.splitBetween.includes(memberId)
  ));
  const referencedByRule = (state.recurringRules ?? []).some((rule) => (
    rule.paidBy === memberId || rule.splitBetween.includes(memberId)
  ));
  const referenced = referencedByExpense || referencedByRule;
  if (referenced) throw new Error(`${member.name} is used by one or more expenses or recurring rules. Edit or delete those records first.`);
  return {
    ...state,
    group: { ...state.group, members: state.group.members.filter((item) => item.id !== memberId) },
  };
}
