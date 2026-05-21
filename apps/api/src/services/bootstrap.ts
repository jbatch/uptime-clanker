import { randomUUID } from "node:crypto";
import { hashPassword } from "../auth/password.js";
import type { UserRepository } from "../repositories/users.js";

export async function ensureBootstrapAdmin(input: {
  users: UserRepository;
  adminEmail: string | null;
  adminPassword: string | null;
}): Promise<void> {
  if (
    !input.adminEmail ||
    !input.adminPassword ||
    input.users.countAdmins() > 0
  ) {
    return;
  }

  await input.users.create({
    id: randomUUID(),
    email: input.adminEmail,
    name: "Admin",
    passwordHash: await hashPassword(input.adminPassword),
    role: "admin",
    createdAt: new Date().toISOString()
  });
}
