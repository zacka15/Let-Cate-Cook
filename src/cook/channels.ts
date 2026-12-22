export type Role='Buyer'|'Partner'|'Both'
export const classify=(type:string):Role=>type==='hotel'?'Both':['event_venue','wedding_venue'].includes(type)?'Partner':'Buyer'
export const buyerSteps=['Identified','In conversation','Tasting scheduled','Tasting delivered']
export const partnerSteps=['Identified','Eligibility checked','In conversation','Application pending','Approved','Recommended']
export type Account={id:string,name:string,role:Role,buyer:string,partner:string,policy:string,notes:string,contact:string,due:string,fit:number,competition:string,capacity:string,action:string}
export function account(id:string,name:string,role:Role):Account{
 return {id,name,role,buyer:buyerSteps[0],partner:partnerSteps[0],policy:'Unknown',notes:'',contact:'',due:'',fit:0,competition:'',capacity:'',action:''}
}
export type Intro={id:string,partner:string,buyer:string,event:string}
export type Sale={id:string,buyer:string,ref:string,cents:number}
export type Book={accounts:Account[],refs:Intro[],sales:Sale[]}
export function recordSale(book:Book,s:Sale){
 if(!s.id.trim()||book.sales.some(x=>x.id.trim().toLowerCase()===s.id.trim().toLowerCase())) throw Error('Use a unique order ID.')
 if(!Number.isSafeInteger(s.cents)||s.cents<=0)throw Error('Enter positive food sales.')
 if(!book.accounts.some(a=>a.id===s.buyer&&a.role!=='Partner'))throw Error('Select a paying buyer.')
 if(s.ref&&!book.refs.some(r=>r.id===s.ref&&r.buyer===s.buyer))throw Error('Referral must match the buyer.')
 return {...book,sales:[...book.sales,s]}
}
export function totals(book:Book,partner?:string){
 const refs=book.refs.filter(r=>!partner||r.partner===partner)
 const attributed=book.sales.filter(s=>refs.some(r=>r.id===s.ref))
 const sum=(sales:Sale[])=>sales.reduce((t,s)=>t+s.cents,0)
 return {refs,attributed,converted:new Set(attributed.map(s=>s.ref)).size,referred:sum(attributed),total:sum(book.sales)}
}
export function progress(book:Book,a:Account,partner:boolean){
 const t=totals(book,a.id)
 const n=partner?t.attributed.length:book.sales.filter(s=>s.buyer===a.id).length
 if(n)return n>1?(partner?'Repeat bookings':'Repeat buyer'):'First paid order'
 return partner?(t.refs.length?'Referral received':a.partner):a.buyer
}
export function nextStep(a:Account,partner:boolean){
 if(!partner)return a.buyer==='Tasting delivered'?'Ask for feedback and the next meal date.':'Confirm the organizer, group size and meal date.'
 if(a.policy==='Exclusive')return 'Hold outreach until the exclusivity terms change.'
 if(['Approved','Recommended'].includes(a.partner))return 'Check upcoming events and offer a current menu.'
 if(a.policy==='Unknown')return 'Ask who selects caterers and whether outside food is allowed.'
 return a.policy==='Approved list'?'Request application steps and insurance requirements.':'Ask how to join the recommended caterer list.'
}
export function saveFile(data:unknown,name:string){
 const a=document.createElement('a')
 a.href=URL.createObjectURL(new Blob([JSON.stringify(data)],{type:'application/json'}))
 a.download=name+'.json'
 a.click()
 setTimeout(()=>URL.revokeObjectURL(a.href),2000)
}

export const guidance={
 open:['Outside catering allowed','When groups book a meeting, do you share lunch recommendations with the organizer?'],
 approval:['Approval mentioned','What steps would we need to take to join your approved catering list?'],
 preferred:['Preferred caterers mentioned','Who reviews new lunch options for your preferred caterer list?'],
 restricted:['Restriction found','Hold outreach until you confirm which events the restriction covers.'],
 conflict:['Conflicting rules','Hold outreach and confirm which policy applies to the room and event.'],
 unknown:['Policy unclear','Can groups bring in an outside caterer for meetings, and who handles those requests?']
}
