import {useState} from 'react'
import type {Scored,mustWin} from './engine'
import {mapsLink,type Listing} from './plan'

export function Picks({items,open}:{items:ReturnType<typeof mustWin>;open:(row:Scored)=>void}){
 if(!items.length)return <p className="warn">No clear targets yet. Review kitchen capabilities and location restrictions.</p>
 return <section className="picks"><div className="eyebrow">Must-win accounts · Start with these {items.length}</div>
 <div>{items.map(({row,why,goal,move},i)=><button key={row.lead.placeId} onClick={()=>open(row)}>
 <span>0{i+1} / {goal} · Fit {row.score}</span><strong>{row.lead.name}</strong>
 <small>{why}</small><b>{row.opportunity.contact}</b><small>{move} →</small>
 </button>)}</div></section>
}

const colors={office:'#175e50',medical:'#b73426',school:'#574b98',partner:'#995400'}
export function TerritoryView({rows,listing,radius,samples,current,open}:{rows:Scored[];listing:Listing;radius:number;samples:Set<string>;current?:Scored;open:(row:Scored)=>void}){
 const [zoom,setZoom]=useState(1)
 if(!current)return null
 const center=listing.location
 const span=radius/zoom
 const latScale=Math.cos(center.latitude*Math.PI/180)
 const selected=current.lead.location
 const anchor=zoom===1?center:selected
 const x=(lon:number)=>50+(lon-anchor.longitude)*69.17*latScale*45/span
 const y=(lat:number)=>50-(lat-anchor.latitude)*69*45/span
 return <section className="board panel">
 <div>
 <div className="links"><b>{span.toFixed(1)} mi radius</b>
 {[1,2,5].map(n=><button key={n} aria-pressed={n===zoom} onClick={()=>setZoom(n)}>{n}×</button>)}</div>
 <div className="scope" aria-label="Buyer locations relative to the kitchen">
 <span className="north">N ↑</span>
 {rows.map(row=>{
   const l=row.lead,left=x(l.location.longitude),top=y(l.location.latitude)
   if(left<2||left>98||top<2||top>98)return null
   return <button key={l.placeId} title={l.name+' · '+row.label} aria-label={'Pin · '+l.name} aria-pressed={current===row}
    className={'dot'+(samples.has(l.placeId)?' tasting':'')} style={{left:left+'%',top:top+'%',background:colors[l.segment]}}
    onClick={()=>open(row)}/>
 })}
 <span className="kitchenMark" title={listing.name} style={{left:x(center.longitude)+'%',top:y(center.latitude)+'%'}}>★</span>
 </div>
 <small>★ Kitchen · Gold ring = sample · North up</small>
 <div className="links">{Object.entries(colors).map(([key,color])=><b key={key} style={{color}}>● {key==='school'?'education & community':key}</b>)}</div>
 </div>
 <div><strong>{current.lead.name}</strong><small>{current.label} · {current.lead.distanceMiles} mi · Fit {current.score}</small>
 <iframe title="Selected buyer on Google Maps" loading="lazy" src={'https://www.google.com/maps?q='+encodeURIComponent(current.lead.name+' '+current.lead.address)+'&output=embed'}/>
 <a href={mapsLink(current.lead)} target="_blank" rel="noreferrer">Google Maps ↗</a></div>
 </section>
}

export function Handoff({listing,radius,items}:{listing:Listing;radius:number;items:ReturnType<typeof mustWin>}){
 const [summary,setSummary]=useState('')
 return <details className="panel handoff"><summary>Have Cate run this strategy →</summary>
 <p>Prepare a private onboarding brief. Nothing is submitted or sent.</p>
 <form onSubmit={e=>{
   e.preventDefault()
   const data=new FormData(e.currentTarget)
   const fields=['Contact','Email','Sample drops per week','Approval owner','Toast history available']
   setSummary([listing.name,listing.address,radius+' miles',...fields.map(k=>k+' — '+data.get(k)),'Priority accounts',...items.map(x=>x.row.lead.name+' · '+x.goal+' · '+x.move)].join('\n'))
 }}>
 <div className="fields">
 <label>Contact<input required name="Contact"/></label><label>Email<input type="email" required name="Email"/></label>
 <label>Sample drops per week<input type="number" min="0" required name="Sample drops per week"/></label><label>Who approves outreach?<input required name="Approval owner"/></label>
 <label>Toast history available<select name="Toast history available"><option>Unsure</option><option>Yes</option><option>No</option></select></label>
 </div><button className="secondary">Prepare brief</button></form>
 {summary&&<><textarea aria-label="Onboarding brief" readOnly rows={8} value={summary}/><a download="Cate-onboarding.txt" href={'data:text/plain;charset=utf-8,'+encodeURIComponent(summary)}>Save brief</a></>}
 </details>
}
