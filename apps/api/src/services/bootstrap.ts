import type { UserRepository } from "@uptime-clanker/storage";
import { randomUUID } from "node:crypto";
import { hashPassword } from "../auth/password.js";

export async function ensureBootstrapAdmin(input: {
  users: UserRepository;
  adminEmail: string | null;
  adminPassword: string | null;
}): Promise<void> {
  if (
    !input.adminEmail ||
    !input.adminPassword ||
    input.users.countActiveAdmins() > 0
  ) {
    return;
  }

  await input.users.upsertBootstrapAdmin({
    id: randomUUID(),
    email: input.adminEmail,
    name: "Admin",
    passwordHash: await hashPassword(input.adminPassword),
    createdAt: new Date().toISOString()
  });
}
