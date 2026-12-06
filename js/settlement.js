export const EXACT_SETTLEMENT_LIMIT = 14;

function assertBalanced(balances) {
  const memberIds = new Set();
  for (const entry of balances) {
    if (typeof entry.memberId !== "string" || !entry.memberId || memberIds.has(entry.memberId)) {
      throw new Error("Every balance must belong to a unique group participant.");
    }
    if (!Number.isSafeInteger(entry.balanceMinor)) {
      throw new Error("Balances must be safe integer amounts in paise.");
    }
    memberIds.add(entry.memberId);
  }
  const total = balances.reduce((sum, entry) => sum + entry.balanceMinor, 0);
  if (!Number.isSafeInteger(total) || total !== 0) {
    throw new Error("Balances must add up to zero before they can be settled.");
  }
}

function matchTransfers(group) {
  const debtors = group.filter((entry) => entry.balanceMinor < 0).map((entry) => ({ ...entry }));
  const creditors = group.filter((entry) => entry.balanceMinor > 0).map((entry) => ({ ...entry }));
  const transfers = [];
  let debtorIndex = 0;
  let creditorIndex = 0;

  while (debtorIndex < debtors.length && creditorIndex < creditors.length) {
    const debtor = debtors[debtorIndex];
    const creditor = creditors[creditorIndex];
    const amountMinor = Math.min(-debtor.balanceMinor, creditor.balanceMinor);
    if (!Number.isSafeInteger(amountMinor) || amountMinor <= 0) {
      throw new Error("Settlement calculation produced an invalid transfer.");
    }
    transfers.push({ from: debtor.memberId, to: creditor.memberId, amountMinor });
    debtor.balanceMinor += amountMinor;
    creditor.balanceMinor -= amountMinor;
    if (debtor.balanceMinor === 0) debtorIndex += 1;
    if (creditor.balanceMinor === 0) creditorIndex += 1;
  }
  return transfers;
}

function greedySettlement(entries) {
  return matchTransfers(entries);
}

function exactPartition(entries) {
  const count = entries.length;
  const totalMasks = 1 << count;
  const sums = new Array(totalMasks).fill(0);
  for (let mask = 1; mask < totalMasks; mask += 1) {
    const bit = mask & -mask;
    const index = 31 - Math.clz32(bit);
    sums[mask] = sums[mask ^ bit] + entries[index].balanceMinor;
  }

  const memo = new Int8Array(totalMasks);
  memo.fill(-1);
  memo[0] = 0;

  function maxGroups(mask) {
    if (memo[mask] !== -1) return memo[mask];
    const first = mask & -mask;
    let best = -1;
    for (let subset = mask; subset; subset = (subset - 1) & mask) {
      if ((subset & first) === 0 || sums[subset] !== 0) continue;
      const remainder = mask ^ subset;
      const groups = 1 + maxGroups(remainder);
      if (groups > best) best = groups;
      if (best === Math.floor(count / 2)) break;
    }
    memo[mask] = best;
    return best;
  }

  const fullMask = totalMasks - 1;
  maxGroups(fullMask);
  const groups = [];
  let remaining = fullMask;
  while (remaining) {
    const first = remaining & -remaining;
    const target = maxGroups(remaining);
    let chosen = 0;
    for (let subset = remaining; subset; subset = (subset - 1) & remaining) {
      if ((subset & first) === 0 || sums[subset] !== 0) continue;
      if (1 + maxGroups(remaining ^ subset) === target) {
        chosen = subset;
        break;
      }
    }
    if (!chosen) throw new Error("Could not reconstruct the exact settlement groups.");
    groups.push(entries.filter((_, index) => (chosen & (1 << index)) !== 0));
    remaining ^= chosen;
  }
  return groups;
}

export function buildSettlement(balanceEntries) {
  const entries = balanceEntries
    .filter((entry) => entry.balanceMinor !== 0)
    .map((entry) => ({ memberId: entry.memberId, balanceMinor: entry.balanceMinor }));
  assertBalanced(entries);
  if (entries.length === 0) return { transfers: [], isOptimal: true, exactLimit: EXACT_SETTLEMENT_LIMIT };

  if (entries.length > EXACT_SETTLEMENT_LIMIT) {
    return {
      transfers: greedySettlement(entries),
      isOptimal: false,
      exactLimit: EXACT_SETTLEMENT_LIMIT,
    };
  }

  const groups = exactPartition(entries);
  return {
    transfers: groups.flatMap(matchTransfers),
    isOptimal: true,
    exactLimit: EXACT_SETTLEMENT_LIMIT,
  };
}
