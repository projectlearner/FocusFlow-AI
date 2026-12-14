export function toPublicUser(user, avatarUrl = null) {
  if (!user) return null;
  return {
    id: String(user._id),
    name: user.name,
    email: user.email,
    role: user.role,
    isActive: Boolean(user.isActive),
    avatarKey: user.avatarKey || null,
    avatarUrl,
    dailyAskLimit: user.dailyAskLimit ?? null,
    dailyAskUnlimited: Boolean(user.dailyAskUnlimited),
    lineBound: Boolean(user.lineUserId),
    activeCourseId: user.activeCourseId ? String(user.activeCourseId) : null,
    createdAt: user.createdAt,
  };
}