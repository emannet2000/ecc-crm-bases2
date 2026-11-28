import {effectiveRole,roleCan} from '@ecc/contracts';
import type {State,Entity} from './types';
export {TEAM_ROLES,roleCan} from '@ecc/contracts';
export function canWork(state:State,action:string,record?:Entity){
 const a=state.user;
 if(!roleCan(a.role,action))return false;
 if(record?.kind==='case'&&action==='CaseHandoverAccepted')return record.handlerId===a.id&&record.handoverStatus==='Pending';
 if(record?.kind==='case'&&action==='LodgementReviewed')return record.handlerId!==a.id&&record.handoverStatus!=='Pending';
 if(record?.kind==='case'&&action==='CaseTransferAccepted')return a.id!==record.transferRequestedBy&&a.branch===record.targetBranch;
 if(record?.kind==='case'&&action==='CaseTransferRejected')return record.status!=='Closed'&&record.transferStatus==='Pending'&&a.branch===record.targetBranch;
 if(record?.kind==='case'&&action==='CaseTransferCancelled')return record.status!=='Closed'&&record.transferStatus==='Pending'&&(a.role==='Admin'||a.branch===record.branch);
 if(action==='CaseLodged'&&record&&!record.processingStartedOn)return false;
 if(a.role==='Admin')return true;
 if(action==='DependentPromoted'&&record){if(record.promotedClientId||record.branch!==a.branch)return false;if(a.role==='Sales')return state.records.some(r=>r.id===record.clientId&&r.ownerId===a.id);}
 if(record?.kind==='dependent'&&action==='DependentSaved'&&effectiveRole(a.role)==='Processing')return state.records.some(c=>c.kind==='case'&&c.clientId===record.clientId&&c.handlerId===a.id&&c.status!=='Closed'&&c.handoverStatus!=='Pending');
 if(record?.kind==='client'&&effectiveRole(a.role)==='Processing'&&['ClientUpdated','ProfileUpdated','PhotoUploaded','DependentSaved'].includes(action))return state.records.some(c=>c.kind==='case'&&c.clientId===record.id&&c.handlerId===a.id&&c.status!=='Closed'&&c.handoverStatus!=='Pending');
 if(record?.kind==='client'&&a.role==='Sales')return record.ownerId===a.id;
 if(record?.kind==='lead'&&a.role!=='Supervisor')return action==='LeadAssigned'?!record.ownerId:record.ownerId===a.id;
 const ca=record?.kind==='case'?record:state.records.find(r=>r.id===record?.caseId);
 if(ca&&ca.branch!==a.branch&&action!=='CaseTransferAccepted')return false;
 if(ca&&effectiveRole(a.role)==='Processing'&&!(record?.kind==='task'&&action==='TaskStatusChanged')&&(ca.handlerId!==a.id||ca.handoverStatus==='Pending'))return false;
 if(record?.kind==='task'&&a.role!=='Supervisor'&&record.assigneeId!==a.id)return false;
 return true;
}
