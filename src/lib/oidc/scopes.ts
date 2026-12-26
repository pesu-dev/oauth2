/**
 * Scope registry: the single source of truth for every scope the authorization server
 * understands, the consent copy shown for it, and whether it needs delegated (vault) mode.
 */

export type ScopeKind = 'identity' | 'resource';

export interface ScopeDefinition {
  name: string;
  kind: ScopeKind;
  /** Short plain-language line shown on the consent screen. */
  consentLabel: string;
  /** One-sentence explanation for consent, docs and the portal. */
  description: string;
  /** Sensitive scopes are highlighted on consent. */
  sensitive: boolean;
  /** Resource scopes call PESU Academy on the student's behalf, so they require a vault. */
  requiresDelegated: boolean;
  /** Claims or data this scope releases (for docs). */
  claims: string[];
}

export const IDENTITY_SCOPES = ['openid', 'name', 'profile', 'email', 'phone', 'offline_access'] as const;

export const SCOPES: readonly ScopeDefinition[] = [
  {
    name: 'openid',
    kind: 'identity',
    consentLabel: 'Confirm your Identity',
    description: 'Verify your PESU account identity via your unique user identifier.',
    sensitive: false,
    requiresDelegated: false,
    claims: ['sub'],
  },
  {
    name: 'name',
    kind: 'identity',
    consentLabel: 'View your Full Name',
    description: 'Your full name registered on PESU Academy.',
    sensitive: false,
    requiresDelegated: false,
    claims: ['name'],
  },
  {
    name: 'profile',
    kind: 'identity',
    consentLabel: 'Access your Student Profile',
    description: 'PRN, SRN, program, branch, semester, section, and campus.',
    sensitive: false,
    requiresDelegated: false,
    claims: ['prn', 'srn', 'program', 'branch', 'semester', 'section', 'campus'],
  },
  {
    name: 'email',
    kind: 'identity',
    consentLabel: 'View your Email Address',
    description: 'Your email registered on PESU Academy.',
    sensitive: false,
    requiresDelegated: false,
    claims: ['email'],
  },
  {
    name: 'phone',
    kind: 'identity',
    consentLabel: 'View your Phone Number',
    description: 'Your contact phone number registered on PESU Academy.',
    sensitive: true,
    requiresDelegated: false,
    claims: ['phone_number'],
  },
  {
    name: 'offline_access',
    kind: 'identity',
    consentLabel: 'Maintain Offline Access',
    description: 'Remain signed into this application without re-authenticating every hour.',
    sensitive: false,
    requiresDelegated: false,
    claims: ['refresh_token'],
  },
  {
    name: 'courses:read',
    kind: 'resource',
    consentLabel: 'Read your courses',
    description: 'Your semesters, the courses you are enrolled in and their syllabus.',
    sensitive: false,
    requiresDelegated: true,
    claims: ['/api/v1/semesters', '/api/v1/courses', '/api/v1/courses/syllabus'],
  },
  {
    name: 'attendance:read',
    kind: 'resource',
    consentLabel: 'Read your attendance',
    description: 'Classes held and attended for each of your courses.',
    sensitive: false,
    requiresDelegated: true,
    claims: ['/api/v1/attendance'],
  },
  {
    name: 'results:read',
    kind: 'resource',
    consentLabel: 'Read your results',
    description: 'ISA marks, ESA grades, SGPA, CGPA and credits.',
    sensitive: true,
    requiresDelegated: true,
    claims: ['/api/v1/results/isa', '/api/v1/results/esa', '/api/v1/results/cgpa'],
  },
  {
    name: 'timetable:read',
    kind: 'resource',
    consentLabel: 'Read your timetable and academic calendar',
    description: 'Your weekly class timetable, and the academic calendar of holidays, tests and events.',
    sensitive: false,
    requiresDelegated: true,
    claims: ['/api/v1/timetable', '/api/v1/calendar'],
  },
  {
    name: 'announcements:read',
    kind: 'resource',
    consentLabel: 'Read your announcements',
    description: 'Announcements posted to you on PESU Academy.',
    sensitive: false,
    requiresDelegated: true,
    claims: ['/api/v1/announcements'],
  },
  {
    name: 'assignments:read',
    kind: 'resource',
    consentLabel: 'Read your assignments',
    description: 'Assignments and their due dates.',
    sensitive: false,
    requiresDelegated: true,
    claims: ['/api/v1/assignments'],
  },
  {
    name: 'photo:read',
    kind: 'resource',
    consentLabel: 'See your student photo',
    description: 'Your PESU Academy profile photo, fetched live and never stored by this service.',
    sensitive: true,
    requiresDelegated: true,
    claims: ['picture', '/api/v1/photo'],
  },
  {
    name: 'seating:read',
    kind: 'resource',
    consentLabel: 'Read your exam seating',
    description: 'Exam hall and seat allocations.',
    sensitive: false,
    requiresDelegated: true,
    claims: ['/api/v1/seating'],
  },
];

const BY_NAME = new Map(SCOPES.map((s) => [s.name, s]));

export function getScope(name: string): ScopeDefinition | undefined {
  return BY_NAME.get(name);
}

export function isKnownScope(name: string): boolean {
  return BY_NAME.has(name);
}

export function allScopeNames(): string[] {
  return SCOPES.map((s) => s.name);
}

/**
 * Splits a space-delimited scope string, drops unknown scopes, and de-duplicates
 * while preserving request order.
 */
export function parseScopes(raw: string | undefined | null): string[] {
  const seen = new Set<string>();
  for (const token of (raw ?? '').split(/\s+/)) {
    if (token && BY_NAME.has(token)) seen.add(token);
  }
  return [...seen];
}

/** True when any requested scope needs the delegated credential vault. */
export function requiresDelegated(scopes: string[]): boolean {
  return scopes.some((s) => BY_NAME.get(s)?.requiresDelegated);
}
