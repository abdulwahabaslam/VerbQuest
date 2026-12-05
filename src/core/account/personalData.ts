import type { AuthUser } from '../auth';
import type { CloudCopy } from '../sync';
import type { UserProgress } from '../types';

export const PERSONAL_DATA_FORMAT = 'verbquest-personal-data';

/** Everything VerbQuest holds about a signed-in learner, for the GDPR right of access and portability. */
export interface PersonalDataExport {
  format: typeof PERSONAL_DATA_FORMAT;
  exportedAt: string;
  account: {
    id: string;
    email: string | null;
    createdAt: string | null;
    privacyPolicyVersion: string | null;
    privacyPolicyAcceptedAt: string | null;
    confirmedMinimumAge: boolean | null;
  };
  /** The progress record stored in the account, exactly as the server holds it. */
  progressInAccount: CloudCopy | null;
  /** The progress currently in this browser (normally the same as the account copy). */
  progressOnThisDevice: UserProgress;
  notes: string[];
}

export function buildPersonalDataExport(
  user: AuthUser,
  device: UserProgress,
  cloud: CloudCopy | null,
  now: Date,
): PersonalDataExport {
  return {
    format: PERSONAL_DATA_FORMAT,
    exportedAt: now.toISOString(),
    account: {
      id: user.id,
      email: user.email,
      createdAt: user.createdAt ?? null,
      privacyPolicyVersion: user.consent?.policyVersion ?? null,
      privacyPolicyAcceptedAt: user.consent?.policyAcceptedAt ?? null,
      confirmedMinimumAge: user.consent?.ageConfirmed ?? null,
    },
    progressInAccount: cloud,
    progressOnThisDevice: device,
    notes: [
      'Your password is stored only as a hash by the account provider and is not included.',
      'Sign-in times and security logs are kept by the account provider (Supabase) for a limited period; ask us if you want a copy.',
      'To restore progress elsewhere, use Settings → Export progress, which creates an importable backup.',
    ],
  };
}
