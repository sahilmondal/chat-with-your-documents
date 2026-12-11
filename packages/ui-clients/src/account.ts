import type { User } from "./generated/models/index.js";
import { apiMutator } from "./mutator.js";

export interface UpdateUserProfileInput {
  name: string;
}

export interface ChangePasswordInput {
  currentPassword: string;
  newPassword: string;
  revokeOtherSessions?: boolean;
}

export interface ChangePasswordResponse {
  token?: string | null;
  user: User;
}

export function updateUserProfile(data: UpdateUserProfileInput): Promise<{ status: boolean }> {
  return apiMutator<{ status: boolean }>({
    url: "/api/auth/update-user",
    method: "POST",
    data,
  });
}

export function changeUserPassword(data: ChangePasswordInput): Promise<ChangePasswordResponse> {
  return apiMutator<ChangePasswordResponse>({
    url: "/api/auth/change-password",
    method: "POST",
    data,
  });
}
