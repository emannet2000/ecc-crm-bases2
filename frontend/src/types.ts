export type Item = { code: string; label: string; required: boolean; received: boolean; documentId?: string };
export type FollowUp = {kind:string;notes:string;nextDate:string;at:string};
export interface Entity {
 id: string; kind: 'lead'|'client'|'case'|'document'|'user'|'template'|'invoice'|'payment'|'agreement'|'application'|'notification'|'dependent'|'task'|'plan'|'request'|'message'|'setting'; version: number; name: string; branch: string;
 createdAt: string; updatedAt: string; status?: string; contact?: string; destination?: string; source?: string;
 email?: string; phone?: string; nationalId?: string; passport?: string; birthDate?: string; role?: string; active?: boolean;
 promotedClientId?:string;sourceDependentId?:string;ownerId?:string;handoverStatus?:string;handoverRequestedBy?:string;handoverAcceptedBy?:string;transferRequestedBy?:string;clientId?: string; caseId?: string; service?: string; handlerId?: string; checklist?: Item[]; followUps?: FollowUp[];
 nextDate?: string; reason?: string; reference?: string; lodgedOn?: string; decidedOn?: string; details?: string;
 templateType?: string; items?:Item[]; body?:string; contentHash?:string; templateVersion?:number; signerName?:string; signedName?:string; signedAt?:string; expiresAt?:string; sourceDocument?:string;
 currency?:string; totalMinor?:number; paidMinor?:number; amountMinor?:number; dueDate?:string; notes?:string; invoiceId?:string; paidOn?:string; method?:string;
 leadId?:string; pathway?:string; payload?:Record<string,unknown>; recordId?:string; recipientId?:string;
 pathwayDetails?:Record<string,string>; profile?:Record<string,unknown>; relationship?:string; citizenship?:string; passportExpires?:string;
 applicants?:{id:string;name:string;passport:string;relationship:string}[];
 milestones?:{code:string;label:string;status:string;dueDate?:string;notes?:string}[];
 reviewStatus?:string;reviewedAt?:string;reviewNotes?:string;reviewedBy?:string;processingStartedOn?:string;reviewInvalidatedAt?:string;reviewInvalidationReason?:string;
 previousAttemptId?:string;nextAttemptId?:string;attempt?:number;grantNumber?:string;validFrom?:string;validUntil?:string;refusalReason?:string;outcome?:string;
 location?:string;taskType?:string;assigneeId?:string;startsAt?:string;appointmentType?:string;escalatedAt?:string;
 invoiceNumber?:string;receiptNumber?:string;refundedMinor?:number;requiredToStart?:boolean;requiredBeforeLodge?:boolean;
 refunds?:{amountMinor:number;reference:string;reason:string;refundedOn:string;refundNumber:string}[];
 instalments?:{invoiceId:string;name:string;amountMinor:number;dueDate:string}[];
 transferStatus?:string;targetBranch?:string;settingType?:string;response?:string;respondedAt?:string;senderName?:string;senderRole?:string;
 documentVersion?:number;expiresOn?:string;replacesId?:string;detailLoaded?:boolean;mustChangePassword?:boolean;
 docType?: string; state?: string; size?: number; checksum?: string;
 photoKey?: string; photoMime?: string; photoSize?: number; photoUploadedAt?: string;
}
export interface Audit {id:string;aggregateId:string;type:string;actor:string;at:string;version:number;data:Record<string,unknown>}
export interface Metrics {activeCases:number;activeLeads:number;clients:number;pendingDocuments:number;overdueDocuments?:number;dueFollowUps:number;overdueTasks:number;unreadReminders:number;pendingHandovers?:number;pendingReview?:number;reviewInvalidated?:number;pendingTransfers?:number;relodgements?:number;leadTotal:number;convertedLeads:number;conversionRate:number;pipeline:Record<string,number>;pathways:Record<string,number>;aging:Record<string,number>;workload:Record<string,number>;balances:Record<string,number>}
export interface State {allBranches?:string[];metrics?:Metrics;pageIds?:string[];total?:number;page?:number;size?:number;auditTotal?:number;relatedTotal?:number;today?:string;timeZone?:string;user:Entity;records:Entity[];audit:Audit[];handlers:{id:string;name:string;branch:string}[];services:string[];branches:string[]}
export interface Field {resourceKind?:string;filters?:Record<string,string>;when?:{key:string;value:string};key:string;label:string;type?:string;options?:{value:string;label:string}[];required?:boolean;hint?:string}
export interface DialogConfig {transform?:'pathwayDetails';title:string;description?:string;type:string;record?:Entity;fields:Field[];initial?:Record<string,string>;submit?:string}
