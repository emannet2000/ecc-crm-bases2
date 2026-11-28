export class ApiError extends Error {constructor(public status:number,message:string,public details:Record<string,unknown>={}){super(message)}}
export async function api<T>(url:string,body?:unknown):Promise<T>{
 const form=body instanceof FormData;
 const res=await fetch('/api'+url,{method:body===undefined?'GET':'POST',credentials:'same-origin',headers:body===undefined?{}:{'X-Requested-With':'ECC-CRM',...(!form?{'Content-Type':'application/json'}:{})},body:body===undefined?undefined:form?body:JSON.stringify(body)});
 const data=await res.json().catch(()=>({message:'The server returned an unreadable response.'}));
 if(!res.ok)throw new ApiError(res.status,data.message||'Request failed.',data.details||{});
 return data as T;
}
