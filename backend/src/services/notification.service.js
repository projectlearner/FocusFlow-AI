import { NOTIFICATION_SOURCES, USER_ROLES } from '../constants/enums.js';
import { Notification, User } from '../models/index.js';
import { AppError } from '../utils/http.js';

export async function listNotifications(userId, { limit = 20, unreadOnly = false } = {}) {
  const filter = { recipientId: userId };
  if (unreadOnly) filter.readAt = null;

  const [items, unreadCount] = await Promise.all([
    Notification.find(filter).sort({ createdAt: -1, _id: -1 }).limit(Math.min(limit, 50)).lean(),
    Notification.countDocuments({ recipientId: userId, readAt: null }),
  ]);

  return { items, unreadCount };
}

export async function markNotificationRead(userId, notificationId) {
  const notif = await Notification.findOne({ _id: notificationId, recipientId: userId });
  if (!notif) {
    throw new AppError(404, 'NOTIFICATION_NOT_FOUND', '找不到該通知');
  }
  if (!notif.readAt) {
    notif.readAt = new Date();
    await notif.save();
  }
  return notif;
}

export async function markAllNotificationsRead(userId) {
  await Notification.updateMany(
    { recipientId: userId, readAt: null },
    { $set: { readAt: new Date() } }
  );
  return { markedAll: true };
}

export async function broadcastSystemAnnouncement(adminUserId, { title, content, urgent = false }) {
  const activeStudents = await User.find({
    role: USER_ROLES.STUDENT,
    isActive: true,
  })
    .select('_id')
    .lean();

  if (activeStudents.length === 0) return { recipientCount: 0 };

  const docs = activeStudents.map((s) => ({
    recipientId: s._id,
    source: NOTIFICATION_SOURCES.SYSTEM_ANNOUNCEMENT,
    title: title.trim(),
    content: content.trim(),
    urgent: Boolean(urgent),
    createdBy: adminUserId,
  }));

  await Notification.insertMany(docs);
  return { recipientCount: docs.length };
}