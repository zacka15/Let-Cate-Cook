import {useState} from 'react'
import {checkText,type Policy} from '../../server/venue-policy.mjs'
import {guidance} from './channels'

export function VenuePolicy({policy,held=false}:{policy?:Policy,held?:boolean}){
 const [label,question]=guidance[policy?.kind??'unknown']
 return <section className="ch-tip">
 <div className="eyebrow">Outside catering · {held?'Review required':'Website clues'}</div>
 <strong>{policy?label:'Research pending'}</strong>
 {policy?.hits.map(h=><p key={h.kind}>“{h.quote}” {/^https?:\/\//i.test(h.source)&&<a href={h.source} target="_blank" rel="noreferrer">Check source ↗</a>}</p>)}
 <p>{held?'Hold outreach. Confirm the location and applicable event rules first.':policy?question:'Run website research to look for catering rules.'}</p>
 </section>
}

export function PolicyPractice(){
 const [text,setText]=useState('Outside catering and alcohol permitted.')
 return <details className="panel"><summary>Check a venue’s catering policy</summary>
 <p>Paste the venue’s wording or try an example. This check stays in your browser and does not update accounts.</p>
 <div className="links">{['Outside catering is allowed.','All caterers must be on our approved list.','No outside catering.'].map((value,i)=><button className="secondary" key={value} onClick={()=>setText(value)}>{['Open','Approval','Restricted'][i]}</button>)}</div>
 <label>Venue wording<textarea rows={3} maxLength={4000} value={text} onChange={e=>setText(e.target.value)}/></label>
 <div aria-live="polite"><VenuePolicy policy={checkText(text)}/></div></details>
}