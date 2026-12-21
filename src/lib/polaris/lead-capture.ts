/** Browser session flag for Polaris One work-email capture. Never stores the email address. */

export const LEAD_CAPTURE_STORAGE_KEY = 'polaris-one-lead-capture';
export const LEAD_CAPTURE_EVENT = 'polaris-one-lead-capture';

export type LeadCaptureStatus = 'saved' | 'dismissed';

export const LEAD_COPY = {
  verdictEyebrow: 'API ACCESS',
  verdictHeading: 'Evaluating Polaris One for production?',
  verdictBody: 'Leave a work email and we will follow up about API access and pilot options.',
  limitEyebrow: 'PRODUCTION ACCESS',
  limitHeading: 'Need to verify more of your own PDFs?',
  limitBody:
    'Production API keys are issued separately from the demo. Leave a work email and we will follow up about API access and pilot options.',
  inputLabel: 'Work email',
  placeholder: 'name@company.com',
  submit: 'Request follow-up',
  saving: 'Saving…',
  dismiss: 'Not now',
  verdictHelper:
    'Optional. Stored for Polaris One follow-up only. Nothing is emailed to you, and the demo works the same with or without it.',
  limitHelper:
    'Optional. Stored for Polaris One follow-up only. Submitting does not add demo runs, and nothing is emailed to you.',
  pilotLink: 'Need a shadow-mode pilot? Use the full request form ↓',
  saved: 'Work email saved. We will follow up about API access.',
  savedLink: 'Add company and volume details ↓',
  empty: 'Enter a work email.',
  invalid: 'Enter a valid work email.',
  rateLimited: 'Too many requests. Try again later.',
  failed: "Couldn't save your email. Try again.",
  limitBannerTitle: 'Demo PDF limit reached.',
  limitBannerBody: 'Uploaded PDF checks are limited in the public demo. The built-in sample scenarios still run.',
} as const;

function isLeadCaptureStatus(value: string | null): value is LeadCaptureStatus {
  return value === 'saved' || value === 'dismissed';
}

export function readLeadCaptureStatus(): LeadCaptureStatus | null {
  if (typeof window === 'undefined') return null;
  try {
    const value = window.sessionStorage.getItem(LEAD_CAPTURE_STORAGE_KEY);
    return isLeadCaptureStatus(value) ? value : null;
  } catch {
    return null;
  }
}

export function writeLeadCaptureStatus(status: LeadCaptureStatus): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(LEAD_CAPTURE_STORAGE_KEY, status);
    window.dispatchEvent(new Event(LEAD_CAPTURE_EVENT));
  } catch {
    // Ignore quota or private-mode failures; capture stays optional.
  }
}

export function leadCaptureHidesForm(status: LeadCaptureStatus | null): boolean {
  return status === 'saved' || status === 'dismissed';
}
