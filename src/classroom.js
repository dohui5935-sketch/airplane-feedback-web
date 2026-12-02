export const classCount = 13
export const groupCount = 7

export function countGroups(groups) {
  if (!Array.isArray(groups)) return 0
  return new Set(groups.filter((group) => Number.isInteger(group) && group >= 1 && group <= groupCount)).size
}

export function flightStateLabel(value) {
  return value === '비행함' ? '활공함' : value
}

export function fillOptions(select, max, unit) {
  for (let number = 1; number <= max; number += 1) {
    select.add(new Option(`${number}${unit}`, number))
  }
}
