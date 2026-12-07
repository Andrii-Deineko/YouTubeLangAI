export type UserRole = 'guest' | 'free' | 'pro' | 'admin';

export interface TierCapabilities {
  cloudSync: boolean;
  lexiconApi: boolean;
  byokLlm: boolean;
  proAiExamples: boolean;
  proAiMonthlyQuota: number;
  cloudMediaSync: boolean;
  adminAccess: boolean;
}

export function getTierCapabilities(role: UserRole): TierCapabilities {
  switch (role) {
    case 'guest':
      return {
        cloudSync: false,
        lexiconApi: false,
        byokLlm: true,
        proAiExamples: false,
        proAiMonthlyQuota: 0,
        cloudMediaSync: false,
        adminAccess: false
      };
    case 'free':
      return {
        cloudSync: true,
        lexiconApi: true,
        byokLlm: true,
        proAiExamples: false,
        proAiMonthlyQuota: 0,
        cloudMediaSync: false,
        adminAccess: false
      };
    case 'pro':
      return {
        cloudSync: true,
        lexiconApi: true,
        byokLlm: true,
        proAiExamples: true,
        proAiMonthlyQuota: 300,
        cloudMediaSync: true,
        adminAccess: false
      };
    case 'admin':
      return {
        cloudSync: true,
        lexiconApi: true,
        byokLlm: true,
        proAiExamples: true,
        proAiMonthlyQuota: 10000,
        cloudMediaSync: true,
        adminAccess: true
      };
  }
}

export interface AuthUser {
  id: string;
  email: string;
  displayName?: string;
  avatarUrl?: string;
  role: UserRole;
  aiMonthlyQuota: number;
  aiMonthlyUsed: number;
  createdAt: string;
}

export interface AuthSession {
  accessToken: string;
  refreshToken: string;
  expiresAt: string;
  user: AuthUser;
}

export type AuthTokensResponse = AuthSession;
