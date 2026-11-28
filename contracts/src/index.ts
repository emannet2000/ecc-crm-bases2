export type Row=Record<string,any>;
export class ContractError extends Error {status=422;}
function check(ok:unknown,message:string):asserts ok {if(!ok)throw new ContractError(message);}
const s=(r:Row,k:string)=>String(r[k]??'').trim();
function required(r:Row,...keys:string[]){for(const k of keys)check(s(r,k),k+' is required.');}
function email(r:Row){check(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s(r,'email')),'Enter a valid email.');}
export function canonical(v:any):string {return v===null||typeof v!=='object'?JSON.stringify(v):Array.isArray(v)?'['+v.map(canonical).join(',')+']':'{'+Object.keys(v).sort().map(k=>JSON.stringify(k)+':'+canonical(v[k])).join(',')+'}';}
export function validateIntake(input:Row){const p=input.payload??input;required(p,'id','pathway');check(/^[A-Za-z0-9_.-]{1,100}$/.test(p.id),'Application ID is invalid.');required(p.applicant??{},'fullName','email');email(p.applicant);check(p.declaration?.confirmed===true,'Application declaration must be confirmed.');const sig=s(p.signature??{},'base64');check(sig.length<=4000000&&/^[A-Za-z0-9+/]*={0,2}$/.test(sig),'Invalid signature.');const bytes=Buffer.from(sig,'base64');check(bytes.length>8&&bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])),'Application requires a PNG signature.');check(JSON.stringify(p).length<=6000000,'Application exceeds 6 MB.');return p;}
export function normalizeForm(body:Row):Row {
 const f=body.fields??{},signature=s(body,'signature');check(signature.startsWith('data:image/png;base64,'),'Application requires a PNG signature.');
 const fullName=s(f,'Full Name')||[s(f,'First Name'),s(f,'Last Name')].filter(Boolean).join(' ');
 return JSON.parse(JSON.stringify({id:body.id,pathway:f['Selected Pathway'],applicant:{fullName,email:f['Email Address'],phone:f['Phone Number'],citizenship:f.Nationality,passport:f['Passport Number'],photo:body.photo??''},address:{city:f.City,stateProvince:f['State / Province'],postalCode:f['Zip / Postal Code'],country:f.Country},education:{latest:{institution:f['Latest Education - University or College Name'],degree:f['Latest Education - Degree'],fieldOfStudy:f['Latest Education - Field of Study'],location:f['Latest Education - Location'],graduationDate:f['Latest Education - Graduation Date']},studyPlan:{country:f['Study Pathway - Planned Country of Study']}},declaration:{confirmed:f['Declaration Confirmed']==='Yes'},signature:{base64:signature.slice(22)},originalFields:f}));
}

export { TEAM_ROLES, effectiveRole, roleCan } from './workflow.js';
