import type { UserRole } from "@uptime-clanker/shared";
import { jwtVerify, SignJWT } from "jose";

export type AuthClaims = {
  userId: string;
  email: string;
  role: UserRole;
};

function secretKey(secret: string): Uint8Array {
  return new TextEncoder().encode(secret);
}

export async function signAuthToken(
  claims: AuthClaims,
  secret: string
): Promise<string> {
  return new SignJWT({
    email: claims.email,
    role: claims.role
  })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(claims.userId)
    .setIssuedAt()
    .setExpirationTime("12h")
    .sign(secretKey(secret));
}

export async function verifyAuthToken(
  token: string,
  secret: string
): Promise<AuthClaims> {
  const { payload } = await jwtVerify(token, secretKey(secret));

  if (
    typeof payload.sub !== "string" ||
    typeof payload.email !== "string" ||
    (payload.role !== "admin" && payload.role !== "user")
  ) {
    throw new Error("Invalid auth token claims");
  }

  return {
    userId: payload.sub,
    email: payload.email,
    role: payload.role
  };
}
