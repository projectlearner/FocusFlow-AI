import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { parse } from 'csv-parse/sync';
import {
  COURSE_STATUSES,
  ENROLLMENT_STATUSES,
  LINE_CONVERSATION_STATES,
  USAGE_EVENTS,
  USER_ROLES,
} from '../constants/enums.js';
import {
  Course,
  Enrollment,
  Faq,
  Notification,
  ShortAsset,
  UsageLog,
  User,
  Video,
  VideoSegment,
} from '../models/index.js';
import { AppError } from '../utils/http.js';

const JOIN_CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

async function generateUniqueJoinCode() {
  for (let attempt = 0; attempt < 10; attempt += 1) {
    let code = '';
    for (let i = 0; i < 6; i += 1) {
      code += JOIN_CODE_CHARS[crypto.randomInt(0, JOIN_CODE_CHARS.length)];
    }
    const exists = await Course.exists({ joinCode: code });
    if (!exists) return code;
  }
  throw new AppError(500, 'JOIN_CODE_GENERATION_FAILED', '無法產生課程加入碼，請重試');
}

// 核心授權檢查 1：誰可以讀取課程（學生僅限 published + active Enrollment）
export async function assertCanAccessCourse(user, courseId) {
  const course = await Course.findById(courseId);
  if (!course) {
    throw new AppError(404, 'COURSE_NOT_FOUND', '找不到該課程');
  }

  if (user.role === USER_ROLES.ADMIN) {
    return { course, enrollment: null };
  }

  if (user.role === USER_ROLES.TEACHER) {
    if (String(course.teacherId) !== String(user.id)) {
      throw new AppError(403, 'COURSE_ACCESS_DENIED', '您沒有存取此課程的權限');
    }
    return { course, enrollment: null };
  }

  if (user.role !== USER_ROLES.STUDENT || course.status !== COURSE_STATUSES.PUBLISHED) {
    throw new AppError(403, 'COURSE_ACCESS_DENIED', '此課程目前未開放存取');
  }

  const enrollment = await Enrollment.findOne({
    studentId: user.id,
    courseId: course._id,
    status: ENROLLMENT_STATUSES.ACTIVE,
  });

  if (!enrollment) {
    throw new AppError(403, 'COURSE_ACCESS_DENIED', '您尚未修習此課程或修課資格已被撤銷');
  }

  return { course, enrollment };
}

// 核心授權檢查 2：誰可以管理課程（僅課程擁有者教師或管理員）
export async function assertCanManageCourse(user, courseId) {
  const course = await Course.findById(courseId);
  if (!course) {
    throw new AppError(404, 'COURSE_NOT_FOUND', '找不到該課程');
  }

  if (user.role === USER_ROLES.ADMIN) {
    return course;
  }

  if (user.role === USER_ROLES.TEACHER && String(course.teacherId) === String(user.id)) {
    return course;
  }

  throw new AppError(403, 'COURSE_MANAGE_DENIED', '您沒有管理此課程的權限');
}

export async function listCoursesForUser(user) {
  if (user.role === USER_ROLES.ADMIN) {
    const courses = await Course.find()
      .populate('teacherId', 'name email')
      .sort({ createdAt: -1 })
      .lean();
    return courses;
  }

  if (user.role === USER_ROLES.TEACHER) {
    const courses = await Course.find({ teacherId: user.id })
      .sort({ createdAt: -1 })
      .lean();
    return courses;
  }

  // 學生：只取 active Enrollment ∩ published Course
  const enrollments = await Enrollment.find({
    studentId: user.id,
    status: ENROLLMENT_STATUSES.ACTIVE,
  }).lean();

  if (enrollments.length === 0) return [];

  const courseIds = enrollments.map((e) => e.courseId);
  const courses = await Course.find({
    _id: { $in: courseIds },
    status: COURSE_STATUSES.PUBLISHED,
  })
    .populate('teacherId', 'name')
    .sort({ createdAt: -1 })
    .lean();

  const enrollmentMap = new Map(enrollments.map((e) => [String(e.courseId), e]));
  return courses.map((course) => {
    const enr = enrollmentMap.get(String(course._id));
    return {
      ...course,
      progress: enr?.progress ?? 0,
      watchedVideoIds: enr?.watchedVideoIds ?? [],
    };
  });
}

export async function createCourse(user, { title, description, status, teacherId }) {
  const resolvedTeacherId =
    user.role === USER_ROLES.ADMIN && teacherId ? teacherId : user.id;

  const teacher = await User.findById(resolvedTeacherId);
  if (!teacher || ![USER_ROLES.TEACHER, USER_ROLES.ADMIN].includes(teacher.role)) {
    throw new AppError(400, 'VALIDATION_ERROR', '指定的授課教師無效');
  }

  const joinCode = await generateUniqueJoinCode();
  const course = await Course.create({
    title: title.trim(),
    description: (description || '').trim(),
    teacherId: resolvedTeacherId,
    joinCode,
    status: status || COURSE_STATUSES.DRAFT,
  });

  return course;
}

export async function updateCourse(
  user,
  courseId,
  { title, description, status, teacherId, allowJoinByCode }
) {
  const course = await assertCanManageCourse(user, courseId);

  if (title !== undefined) course.title = title.trim();
  if (description !== undefined) course.description = description.trim();
  if (status !== undefined) course.status = status;
  if (allowJoinByCode !== undefined) course.allowJoinByCode = Boolean(allowJoinByCode);

  if (user.role === USER_ROLES.ADMIN && teacherId !== undefined) {
    const teacher = await User.findById(teacherId);
    if (!teacher || ![USER_ROLES.TEACHER, USER_ROLES.ADMIN].includes(teacher.role)) {
      throw new AppError(400, 'VALIDATION_ERROR', '指定的授課教師無效');
    }
    course.teacherId = teacherId;
  }

  await course.save();
  return course;
}

export async function deleteCourse(user, courseId) {
  const course = await assertCanManageCourse(user, courseId);

  // 清除該課程在 LINE 上的選課狀態
  await User.updateMany(
    { activeCourseId: course._id },
    {
      $set: {
        activeCourseId: null,
        lineConversationState: LINE_CONVERSATION_STATES.IDLE,
        lineConversationHistory: [],
      },
    }
  );

  // 連帶清理課程關聯資料（保留 questions 與 usage_logs 作為歷史統計）
  await Promise.all([
    Enrollment.deleteMany({ courseId: course._id }),
    VideoSegment.deleteMany({ courseId: course._id }),
    Faq.deleteMany({ courseId: course._id }),
    ShortAsset.deleteMany({ courseId: course._id }),
    Notification.deleteMany({ courseId: course._id }),
    Video.deleteMany({ courseId: course._id }),
  ]);

  await course.deleteOne();
  return { deletedCourseId: String(course._id) };
}

export async function joinCourseByCode(user, joinCode) {
  if (user.role !== USER_ROLES.STUDENT) {
    throw new AppError(403, 'FORBIDDEN', '只有學生帳號可使用加入碼加入課程');
  }

  const normalizedCode = joinCode.trim().toUpperCase();
  const course = await Course.findOne({
    joinCode: normalizedCode,
    status: COURSE_STATUSES.PUBLISHED,
  });

  if (!course) {
    throw new AppError(404, 'COURSE_NOT_FOUND', '加入碼無效，或課程尚未發布');
  }

  if (course.allowJoinByCode === false) {
    throw new AppError(403, 'COURSE_JOIN_LOCKED', '此課程已鎖定加入碼，請聯絡授課教師由名單加入');
  }

  const enrollment = await Enrollment.findOneAndUpdate(
    { studentId: user.id, courseId: course._id },
    {
      $set: {
        status: ENROLLMENT_STATUSES.ACTIVE,
        revokedAt: null,
        revokedBy: null,
      },
      $setOnInsert: {
        enrolledAt: new Date(),
        assignedBy: user.id,
      },
    },
    { upsert: true, new: true }
  );

  return { course, enrollment };
}

export async function listEnrollments(user, courseId) {
  await assertCanManageCourse(user, courseId);
  return Enrollment.find({ courseId })
    .populate('studentId', 'name email isActive')
    .sort({ status: 1, enrolledAt: -1 })
    .lean();
}

export async function assignStudentByEmail(user, courseId, studentEmail) {
  const course = await assertCanManageCourse(user, courseId);
  const normalizedEmail = studentEmail.trim().toLowerCase();

  const student = await User.findOne({
    email: normalizedEmail,
    role: USER_ROLES.STUDENT,
    isActive: true,
  });

  if (!student) {
    throw new AppError(404, 'STUDENT_NOT_FOUND', '找不到此 Email 的啟用中學生帳號');
  }

  const enrollment = await Enrollment.findOneAndUpdate(
    { studentId: student._id, courseId: course._id },
    {
      $set: {
        status: ENROLLMENT_STATUSES.ACTIVE,
        assignedBy: user.id,
        revokedAt: null,
        revokedBy: null,
      },
      $setOnInsert: {
        enrolledAt: new Date(),
      },
    },
    { upsert: true, new: true }
  );

  return enrollment;
}

export async function importStudentsFromCsv(user, courseId, csvText) {
  const course = await assertCanManageCourse(user, courseId);

  let records;
  try {
    records = parse(csvText.replace(/^\uFEFF/, ''), {
      columns: true,
      skip_empty_lines: true,
      trim: true,
    });
  } catch {
    throw new AppError(400, 'VALIDATION_ERROR', 'CSV 格式解析失敗，請確認使用 UTF-8 編碼');
  }

  if (!Array.isArray(records) || records.length === 0) {
    throw new AppError(400, 'VALIDATION_ERROR', '名單內容為空');
  }
  if (records.length > 200) {
    throw new AppError(400, 'VALIDATION_ERROR', '單次匯入最多 200 筆資料');
  }

  const created = [];
  const enrolled = [];
  const skipped = [];
  const seenEmails = new Set();

  for (let idx = 0; idx < records.length; idx += 1) {
    const row = records[idx];
    const rowNumber = idx + 2;
    const name = String(row['姓名'] ?? row.name ?? '').trim();
    const email = String(row['Email'] ?? row['信箱'] ?? row.email ?? '').trim().toLowerCase();
    const studentNo = String(row['學號'] ?? row.studentId ?? row.studentNo ?? '').trim();

    if (!name || !email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      skipped.push({ row: rowNumber, email, reason: '姓名空白或 Email 格式錯誤' });
      continue;
    }
    if (seenEmails.has(email)) {
      skipped.push({ row: rowNumber, email, reason: '檔案內 Email 重複' });
      continue;
    }
    seenEmails.add(email);

    let student = await User.findOne({ email });
    if (!student) {
      if (studentNo.length < 4) {
        skipped.push({ row: rowNumber, email, reason: '尚無帳號且學號不足 4 碼，無法建立初始密碼' });
        continue;
      }
      const passwordHash = await bcrypt.hash(studentNo, 10);
      student = await User.create({
        name,
        email,
        passwordHash,
        role: USER_ROLES.STUDENT,
      });
      created.push(email);
    } else if (student.role !== USER_ROLES.STUDENT || !student.isActive) {
      skipped.push({ row: rowNumber, email, reason: '帳號非學生身分或已停用' });
      continue;
    }

    await Enrollment.findOneAndUpdate(
      { studentId: student._id, courseId: course._id },
      {
        $set: {
          status: ENROLLMENT_STATUSES.ACTIVE,
          assignedBy: user.id,
          revokedAt: null,
          revokedBy: null,
        },
        $setOnInsert: { enrolledAt: new Date() },
      },
      { upsert: true }
    );
    enrolled.push(email);
  }

  return { created, enrolled, skipped };
}

export async function revokeStudentEnrollment(user, courseId, studentId) {
  const course = await assertCanManageCourse(user, courseId);

  const enrollment = await Enrollment.findOne({
    studentId,
    courseId: course._id,
    status: ENROLLMENT_STATUSES.ACTIVE,
  });

  if (!enrollment) {
    throw new AppError(404, 'ENROLLMENT_NOT_FOUND', '找不到該學生的有效修課紀錄');
  }

  enrollment.status = ENROLLMENT_STATUSES.REVOKED;
  enrollment.revokedAt = new Date();
  enrollment.revokedBy = user.id;
  await enrollment.save();

  // 清除該學生在 LINE 上的此課程範圍
  await User.updateOne(
    { _id: studentId, activeCourseId: course._id },
    {
      $set: {
        activeCourseId: null,
        lineConversationState: LINE_CONVERSATION_STATES.IDLE,
        lineConversationHistory: [],
      },
    }
  );

  return enrollment;
}

export async function recordVideoOpened(user, courseId, videoId) {
  const { course } = await assertCanAccessCourse(user, courseId);
  const belongsToCourse = course.videoIds.some((id) => String(id) === String(videoId));
  if (!belongsToCourse) {
    throw new AppError(404, 'VIDEO_NOT_FOUND', '此課程沒有這支影片');
  }

  await UsageLog.create({
    userId: user.id,
    courseId: course._id,
    videoId,
    event: USAGE_EVENTS.VIDEO_OPEN,
  });
}

export async function markVideoWatched(user, courseId, videoId) {
  const { course, enrollment } = await assertCanAccessCourse(user, courseId);
  const belongsToCourse = course.videoIds.some((id) => String(id) === String(videoId));
  if (!belongsToCourse) {
    throw new AppError(404, 'VIDEO_NOT_FOUND', '此課程沒有這支影片');
  }

  if (!enrollment) {
    return { progress: 100 };
  }

  const alreadyWatched = enrollment.watchedVideoIds.some((id) => String(id) === String(videoId));
  if (!alreadyWatched) {
    enrollment.watchedVideoIds.push(videoId);
    const totalVideos = Math.max(course.videoIds.length, 1);
    const validWatched = enrollment.watchedVideoIds.filter((id) =>
      course.videoIds.some((cid) => String(cid) === String(id))
    );
    enrollment.progress = Math.min(100, Math.round((validWatched.length / totalVideos) * 100));
    await enrollment.save();

    await UsageLog.create({
      userId: user.id,
      courseId: course._id,
      videoId,
      event: USAGE_EVENTS.WATCH,
    });
  }

  return {
    progress: enrollment.progress,
    watchedVideoIds: enrollment.watchedVideoIds,
  };
}