import type { PublicUser, UserRole } from "@uptime-clanker/shared";
import type { DatabaseConnection } from "./connection.js";

export type UserRecord = PublicUser & {
  passwordHash: string;
};

type UserRow = {
  id: string;
  email: string;
  name: string;
  password_hash: string;
  role: UserRole;
  disabled: 0 | 1;
  created_at: string;
};

function mapUser(row: UserRow): UserRecord {
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    role: row.role,
    disabled: row.disabled === 1,
    createdAt: row.created_at,
    passwordHash: row.password_hash
  };
}

export class UserRepository {
  constructor(private readonly db: DatabaseConnection) {}

  countActiveAdmins(): number {
    const row = this.db
      .prepare(
        "SELECT COUNT(*) AS count FROM users WHERE role = 'admin' AND disabled = 0"
      )
      .get() as { count: number };
    return row.count;
  }

  create(input: {
    id: string;
    email: string;
    name: string;
    passwordHash: string;
    role: UserRole;
    createdAt: string;
  }): PublicUser {
    this.db
      .prepare(
        `
          INSERT INTO users (
            id, email, name, password_hash, role, disabled, created_at
          )
          VALUES (@id, @email, @name, @passwordHash, @role, 0, @createdAt)
        `
      )
      .run(input);

    return {
      id: input.id,
      email: input.email,
      name: input.name,
      role: input.role,
      disabled: false,
      createdAt: input.createdAt
    };
  }

  upsertBootstrapAdmin(input: {
    id: string;
    email: string;
    name: string;
    passwordHash: string;
    createdAt: string;
  }): PublicUser {
    this.db
      .prepare(
        `
          INSERT INTO users (
            id, email, name, password_hash, role, disabled, created_at
          )
          VALUES (@id, @email, @name, @passwordHash, 'admin', 0, @createdAt)
          ON CONFLICT(email) DO UPDATE SET
            name = excluded.name,
            password_hash = excluded.password_hash,
            role = 'admin',
            disabled = 0
        `
      )
      .run(input);

    const user = this.findByEmail(input.email);

    if (!user) {
      throw new Error("Bootstrap admin was not available after upsert");
    }

    return user;
  }

  findByEmail(email: string): UserRecord | null {
    const row = this.db
      .prepare("SELECT * FROM users WHERE email = ?")
      .get(email) as UserRow | undefined;
    return row ? mapUser(row) : null;
  }

  findById(id: string): PublicUser | null {
    const row = this.db.prepare("SELECT * FROM users WHERE id = ?").get(id) as
      | UserRow
      | undefined;
    return row ? mapUser(row) : null;
  }

  list(): PublicUser[] {
    const rows = this.db
      .prepare("SELECT * FROM users ORDER BY created_at ASC")
      .all() as UserRow[];
    return rows.map(mapUser);
  }

  setDisabled(id: string, disabled: boolean): PublicUser | null {
    this.db
      .prepare("UPDATE users SET disabled = @disabled WHERE id = @id")
      .run({ id, disabled: disabled ? 1 : 0 });

    return this.findById(id);
  }
}
