import bcrypt from 'bcryptjs';
import { connectDatabase, disconnectDatabase } from '../config/db.js';
import { env } from '../config/env.js';
import { USER_ROLES } from '../constants/enums.js';
import { User } from '../models/index.js';

async function main() {
  await connectDatabase(env.mongodbUri);

  const accounts = [
    { name: '示範教師', email: 'teacher@teachclass.local', password: 'password123', role: USER_ROLES.TEACHER },
    { name: '系統管理員', email: 'admin@teachclass.local', password: 'password123', role: USER_ROLES.ADMIN },
    { name: '測試學生', email: 'student@teachclass.local', password: 'password123', role: USER_ROLES.STUDENT },
  ];

  for (const acc of accounts) {
    const passwordHash = await bcrypt.hash(acc.password, 10);
    await User.findOneAndUpdate(
      { email: acc.email },
      { $setOnInsert: { name: acc.name, email: acc.email, passwordHash, role: acc.role, isActive: true } },
      { upsert: true }
    );
    console.log(`[Seed] 已就緒: ${acc.role} -> ${acc.email} (密碼: ${acc.password})`);
  }

  await disconnectDatabase();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});