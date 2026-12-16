import {useState} from 'react'
import {saveFile,account,buyerSteps,partnerSteps,recordSale,totals,progress,nextStep,type Account,type Book,type Role} from './channels'
import './channels.css'

const money=(n:number)=>(n/100).toLocaleString('en-US',{style:'currency',currency:'USD'})
const uid=()=>crypto.randomUUID()
export function Channels({initial,storage,title}:{initial:Book,storage:string,title:string}){
 const [book,setBook]=useState<Book>(()=>{try{return JSON.parse(localStorage.getItem(storage)||'null')||initial}catch{return initial}})
 const [tab,select]=useState('Referral partners'),[id,focus]=useState(''),[q,search]=useState(''),[alert,msg]=useState('')
 const [adding,add]=useState(false)
 const partner=tab==='Referral partners',report=tab==='Performance'
 const {accounts,refs,sales}=book
 const buyers=accounts.filter(a=>a.role!=='Partner'),partners=accounts.filter(a=>a.role!=='Buyer')
 const list=(partner?partners:buyers).filter(a=>a.name.toLowerCase().includes(q.toLowerCase())).sort((a,b)=>b.fit-a.fit)
 const active=list.find(a=>a.id===id)||list[0]
 const all=totals(book)
 const name=(key:string)=>accounts.find(a=>a.id===key)?.name
 function commit(b:Book){
 setBook(b)
 try{localStorage.setItem(storage,JSON.stringify(b));msg('')}catch{msg('Browser storage unavailable. Save a backup before leaving.')}
 }
 function update(fields:Partial<Account>){
 commit({...book,accounts:accounts.map(a=>a.id===active.id?{...a,...fields}:a)})
 }
 function go(t:string,key=''){select(t);focus(key);search('');add(false);msg('')}
 function options(items:Account[]){return items.map(a=><option key={a.id} value={a.id}>{a.name}</option>)}
 function metric(label:string,value:string|number){return <div><small>{label}</small><strong>{value}</strong></div>}
 const stats=active&&totals(book,active.id)
 const paid=active&&sales.filter(s=>s.buyer===active.id)
 const links=active&&refs.filter(r=>(partner?r.partner:r.buyer)===active.id)
 return <div className="channels">
 <div className="ch-head"><div><b>✳  Let Cate Cook</b> / {title}</div>
 <div><button onClick={()=>saveFile(book,'Cate-backup')}>Save backup</button>
 <label className="ch-import">Import<input type="file" accept=".json" onChange={async e=>{
 const file=e.target.files?.[0];e.target.value=''
 if(!file)return
 try{
 const data=JSON.parse(await file.text())
 if(Array.isArray(data)){
 const fresh:Account[]=[]
 for(const row of data){
 if(typeof row.name!=='string'||typeof row.id!=='string'||!['Buyer','Partner','Both'].includes(row.role))throw Error()
 if(![...accounts,...fresh].some(a=>a.id===row.id||a.name.toLowerCase()===row.name.toLowerCase()))fresh.push(account(row.id,row.name,row.role))
 }
 commit({...book,accounts:[...accounts,...fresh]});window.alert(fresh.length+' new accounts added.')
 }else{
 if(!Array.isArray(data.accounts)||!Array.isArray(data.refs)||!Array.isArray(data.sales)||data.accounts.some((a:Account)=>typeof a.name!=='string'||typeof a.id!=='string'))throw Error()
 let checked:Book={...data,sales:[]}
 for(const item of data.sales)checked=recordSale(checked,item)
 if(confirm('Replace this workspace with the selected backup?'))commit(checked)
 }
 }catch{msg('Choose a valid Cate plan or backup.')}
 }}/></label></div></div>
 <h1>Sales relationships</h1><p>Local to this browser · Save a backup before switching devices. No emails sent.</p>
 <div className="ch-nav">{['Direct buyers','Referral partners','Performance'].map((t,i)=><button key={t} aria-pressed={tab===t} onClick={()=>go(t)}>{t} {i===0?buyers.length:i===1?partners.length:''}</button>)}<button className="primary" onClick={()=>add(!adding)}>{adding?'Cancel':'+ Add account'}</button></div>
 {alert&&<p role="alert">{alert}</p>}
 {adding&&<form onSubmit={e=>{
 e.preventDefault()
 const data=new FormData(e.currentTarget),n=String(data.get('name')).trim(),role=data.get('role') as Role
 if(!n||accounts.some(a=>a.name.toLowerCase()===n.toLowerCase()))return msg('Use a unique account name. For an existing account, change its role to Both.')
 const a=account(uid(),n,role)
 go(role==='Partner'?'Referral partners':'Direct buyers',a.id);commit({...book,accounts:[...accounts,a]})
 }}><label>Organization<input name="name" required/></label><label>Role<select name="role" defaultValue={partner?'Partner':'Buyer'}><option>Buyer</option><option>Partner</option><option>Both</option></select></label><button className="primary">Create account</button></form>}
 {report?<section>
 <div className="ch-metrics">{metric('Total food sales',money(all.total))}{metric('Direct',money(all.total-all.referred))}{metric('Referred',money(all.referred))}{metric('Converted referrals',all.converted+' / '+refs.length)}</div>
 <h2>Partner performance</h2><p>{partners.filter(a=>['Approved','Recommended'].includes(a.partner)).length} approved or recommended · Each order counts once in total sales.</p>
 {partners.map(a=>{const t=totals(book,a.id);return <button className="ch-row" key={a.id} onClick={()=>go('Referral partners',a.id)}><b>{a.name}</b><span>{t.refs.length} referrals · {t.attributed.length} orders</span><strong>{money(t.referred)}</strong></button>})}
 <h2>Paid orders</h2>{!sales.length&&<p>Record an order under its paying buyer.</p>}
 {sales.map(s=><div className="ch-row" key={s.id}><b>{s.id} · {name(s.buyer)}</b><span>{s.ref?name(refs.find(r=>r.id===s.ref)!.partner):'Direct'}</span>{money(s.cents)}<button onClick={()=>{if(confirm('Remove this order from local totals?'))commit({...book,sales:sales.filter(x=>x!==s)})}}>Remove</button></div>)}</section>:
 <div className="ch-grid"><aside><input placeholder="Search accounts" aria-label="Search accounts" value={q} onChange={e=>search(e.target.value)}/>
 {list.map(a=><button key={a.id} aria-pressed={a===active} onClick={()=>{focus(a.id);msg('')}}><b>{a.name}</b><small>{progress(book,a,partner)}{partner&&a.fit?' · Fit '+a.fit+'/10':''}{a.due?' · '+a.due:''}</small></button>)}</aside>
 {!active?<section><h2>{q?'No matches':'Add your first account'}</h2><p>Use Add account or import a plan from the restaurant preview.</p></section>:
 <section key={active.id+tab}><div className="eyebrow">{partner?'Referral partner':'Direct buyer'} · {progress(book,active,partner)}</div>
 <h2>{active.name}</h2>
 <div className="ch-metrics">{partner?<>{metric('Referrals',links.length)}{metric('Paid bookings',stats.attributed.length)}{metric('Referred sales',money(stats.referred))}</>:<>{metric('Paid orders',paid.length)}{metric('Food sales',money(paid.reduce((n,s)=>n+s.cents,0)))}</>}</div>
 <div className="ch-tip"><b>Next move</b><br/>{(active.policy==="Exclusive"&&partner?"":active.action)||nextStep(active,partner)}</div>
 <div className="ch-fields">
 <label>Account role<select value={active.role} onChange={e=>{
 const role=e.target.value as Role
 if((role==='Buyer'&&stats.refs.length)||(role==='Partner'&&(paid.length||refs.some(r=>r.buyer===active.id))))return msg('Keep Both to preserve linked activity.')
 update({role});if(role!=='Both')go(role==='Buyer'?'Direct buyers':'Referral partners',active.id)
 }}><option>Buyer</option><option>Partner</option><option>Both</option></select></label>
 <label>{partner?'Partner status':'Buyer status'}<select value={partner?active.partner:active.buyer} onChange={e=>update(partner?{partner:e.target.value}:{buyer:e.target.value})}>{(partner?partnerSteps:buyerSteps).map(s=><option key={s}>{s}</option>)}</select></label>
 {partner&&<><label>Catering policy<select value={active.policy} onChange={e=>update({policy:e.target.value})}>{['Unknown','Open','Approved list','Recommended list','Exclusive'].map(s=><option key={s}>{s}</option>)}</select></label>
 <label>Partner fit / 10<input type="number" min="1" max="10" placeholder="Unrated" value={active.fit||''} onChange={e=>update({fit:Math.min(10,Math.max(0,Math.round(+e.target.value)))})}/></label>
 <label>Capacity &amp; event volume<textarea value={active.capacity} onChange={e=>update({capacity:e.target.value})}/></label>
 <label>Existing caterers<textarea value={active.competition} onChange={e=>update({competition:e.target.value})}/></label></>}
 <label>Decision-maker<textarea value={active.contact} onChange={e=>update({contact:e.target.value})}/></label>
 <label>Follow up<input type="date" value={active.due} onChange={e=>update({due:e.target.value})}/></label></div>
 <label>Next action<textarea value={active.action} placeholder={nextStep(active,partner)} onChange={e=>update({action:e.target.value})}/></label>
 <label>Research &amp; relationship notes<textarea value={active.notes} onChange={e=>update({notes:e.target.value})}/></label>
 <h3>{partner?'Record a referral':'Record a paid order'}</h3>
 {partner?buyers.some(b=>b!==active)?<form onSubmit={e=>{
 e.preventDefault();const data=new FormData(e.currentTarget),buyer=String(data.get('buyer')),event=String(data.get('event')).trim()
 if(!event||links.some(r=>r.buyer===buyer&&r.event.toLowerCase()===event.toLowerCase()))return msg('Use a distinct event or introduction.')
 commit({...book,refs:[...refs,{id:uid(),partner:active.id,buyer,event}]});e.currentTarget.reset()
 }}><label>Referred buyer<select name="buyer">{options(buyers.filter(b=>b!==active))}</select></label><label>Event or introduction<input name="event" required/></label><button className="primary">Log referral</button></form>:<p>Add the referred organization as a buyer first.</p>:
 <form onSubmit={e=>{
 e.preventDefault();const data=new FormData(e.currentTarget)
 try{commit(recordSale(book,{id:String(data.get('order')).trim(),buyer:active.id,cents:Math.round(Number(data.get('amount'))*100),ref:String(data.get('ref'))}));e.currentTarget.reset()}catch(err){window.alert((err as Error).message)}
 }}><label>Order ID<input name="order" required/></label><label>Food sales ($)<input type="number" name="amount" min=".01" step=".01" required/></label>
 <label>Source<select name="ref"><option value="">Direct</option>{links.map(r=><option key={r.id} value={r.id}>{name(r.partner)} · {r.event}</option>)}</select></label><button className="primary">Save order</button></form>}
 {links.map(r=><button key={r.id} className="ch-row" onClick={()=>go(partner?'Direct buyers':'Referral partners',partner?r.buyer:r.partner)}>{name(partner?r.buyer:r.partner)} · {r.event} ↗</button>)}
 {(partner?stats.attributed:paid).map(s=><div className="ch-row" key={s.id}>{s.id} · {name(s.buyer)}<strong>{money(s.cents)}</strong></div>)}
 </section>}</div>}</div>
}
