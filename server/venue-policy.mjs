// Match individual clauses, preserving the original wording for operator review.
const outside = /(?:outside|external|third[- ]party) (?:food|caterers?|catering)(?: and (?:alcohol|beverages?|drinks?))?/
const blocked = new RegExp('\\b(?:no '+outside.source+'|'+outside.source+' (?:is |are )?(?:not (?:allowed|permitted|accepted)|prohibited|forbidden)|(?:do not|don’t|don\'t|cannot) (?:allow|accept) '+outside.source+'|exclusive caterer|must use (?:our |the )?in[- ]house cater(?:ing|er))\\b','i')
const open = new RegExp('\\b(?:'+outside.source+' (?:is |are )?(?:permitted|allowed|welcome|accepted)|(?:allow|welcome|accept) '+outside.source+'|bring (?:in )?your own caterer|(?:use|choose) any (?:licensed )?caterer)\\b','i')
const approval = /\b(?:approved (?:list of )?(?:food vendors?|catering partners?|caterers?|catering vendors?)|(?:caterers?|catering) (?:must|need to) be (?:on (?:our |the )?)?(?:pre[- ]?)?approved|list of approved caterers|approved (?:vendor|catering) list)\b/i
const preferred = /\b(?:recommended|preferred|suggested) (?:list of )?(?:food vendors?|catering (?:partners?|list|vendors?)|caterers?)\b/i

export function policyHit(line){
 if(blocked.test(line))return 'restricted'
 if(/\?|\b(?:no|never|not|cannot|can't|can’t|don’t|don't|may not|unless)\b/i.test(line))return null
 if(approval.test(line)&&/cater|food/i.test(line))return 'approval'
 if(/\b(?:only|except|subject to|with (?:prior )?approval|requires? approval|if|limited to)\b/i.test(line))return null
 if(open.test(line))return 'open'
 if(preferred.test(line))return 'preferred'
 return null
}
export function policyResult(hits){
 const kinds=new Set(hits.map(h=>h.kind))
 const kind=kinds.has('restricted')?(kinds.size>1?'conflict':'restricted'):
  kinds.has('approval')?'approval':kinds.has('open')?'open':kinds.has('preferred')?'preferred':'unknown'
 return {kind,hits}
}
export function checkText(text){
 const hits=[]
 for(const phrase of text.split(/[\n.!;]+/)){
  const kind=policyHit(phrase)
  if(kind&&!hits.some(h=>h.kind===kind))hits.push({kind,quote:phrase.trim().slice(0,600),source:''})
 }
 return policyResult(hits)
}
