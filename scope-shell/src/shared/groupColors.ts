/**
 * Group identity colors (cyan, blue, violet, teal), cycled by a group's
 * position in the group list. Shared so a group has the same color in every
 * application. These identify groups; they never mean status.
 */
export const GROUP_COLORS = ['#38E8F2', '#82B2FF', '#CEACFF', '#49E2CD'];

export const groupColor = (index: number) => GROUP_COLORS[((index % GROUP_COLORS.length) + GROUP_COLORS.length) % GROUP_COLORS.length];
