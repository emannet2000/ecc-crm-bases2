// Shared by API authorization and workspace action visibility.
export const TEAM_ROLES = ['Sales', 'Processing', 'Finance', 'Supervisor', 'Admin'] as const;
export const effectiveRole = (role?: string) => role === 'Staff' ? 'Processing' : role;
const sales = ['LeadCaptured','LeadAssigned','FollowUpLogged','LeadQualified','LeadLost','LeadConverted','LeadLinkedToClient','ClientRegistered','DependentPromoted','ClientUpdated','ProfileUpdated','DependentSaved','PhotoUploaded','CaseOpened'];
const processing = ['ClientUpdated','ProfileUpdated','DependentSaved','PhotoUploaded','CaseOpened','CaseHandoverAccepted','CaseApplicantAdded','CaseApplicantRemoved','CaseStatusChanged','CaseReviewRequested','CaseProcessingStarted','CaseLodged','DecisionRecorded','CaseClosed','DocumentUploaded','DocumentVerified','DocumentRejected','DocumentExpiryUpdated','ChecklistItemAdded','MilestoneUpdated','PathwayDetailsUpdated','TaskSaved','TaskStatusChanged','InformationRequested','MessageSent','RequestResponded','RequestClosed','AgreementCreated','AgreementVoided','AgreementSent'];
const finance = ['InvoiceCreated','PaymentPlanCreated','PaymentRecorded','PaymentRefunded','InvoiceVoided'];
const supervisor = [...sales,...processing,'ClientAssigned','HandlerAssigned','LodgementReviewed','CaseRelodged','DocumentVerificationRevoked','CaseTransferRequested','CaseTransferAccepted','CaseTransferCancelled','CaseTransferRejected'];
export function roleCan(role: string | undefined, action: string): boolean {
 role = effectiveRole(role);
 if (role === 'Admin') return true;
 if (action === 'TaskStatusChanged' && ['Sales','Processing','Finance','Supervisor'].includes(role || '')) return true;
 if (action === 'NotificationRead') return role !== 'Client';
 if (role === 'Client') return ['MessageSent','RequestResponded','DocumentUploaded'].includes(action);
 return (role === 'Sales' ? sales : role === 'Processing' ? processing : role === 'Finance' ? finance : role === 'Supervisor' ? supervisor : []).includes(action);
}
