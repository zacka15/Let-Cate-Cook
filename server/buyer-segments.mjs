// Search terms and name cues are hypotheses. Require evidence from the actual
// listing and let the restaurant confirm the occasion before a tasting.
export const specialties = [
 {key:'title_closing', label:'Title & closing', query:'title company real estate closing', pattern:/\b(title|escrow|closing services|settlement services)\b/i,
  base:'real_estate_office',segment:'office',booker:'Closing coordinator',occasion:'Closing-day lunches'},
 {key:'production',label:'Creative & production',query:'film production company or creative agency',pattern:/\b(creative|productions?|film|recording studio|media agency)\b/i,
  base:'corporate_office',segment:'office',booker:'Production coordinator',occasion:'Crew meals on shoot days'},
 {key:'architecture',label:'Architecture & design',query:'architecture and design firm',pattern:/\b(architects?|architecture|design|interiors)\b/i,
  base:'corporate_office',segment:'office',booker:'Studio manager',occasion:'Client presentations and project reviews'},
 {key:'investment',label:'Investment & private equity',query:'investment firm private equity',pattern:/\b(investments?|private equity|capital partners|asset management|venture capital)\b/i,
  base:'law_firm',segment:'office',booker:'Executive assistant',occasion:'Investor meetings'},
 {key:'health_admin',label:'Healthcare administration',query:'healthcare corporate headquarters',pattern:/\b(healthcare management|health systems?|health administration|healthcare administration|medical management)\b/i,
  base:'corporate_office',segment:'medical',booker:'Administrative coordinator',occasion:'Training days for staff'},
 {key:'sports_nutrition',label:'Sports nutrition & teams',query:'university athletics department sports performance',pattern:/\b(athletics?|sports nutrition|sports performance|athletic department)\b/i,
  base:'athletics',segment:'school',booker:'Director of sports nutrition',occasion:'Post-practice and travel meals'},
 {key:'software',label:'Software & technology',query:'software company',pattern:/\b(software|saas|technologies|cloud computing|tech company)\b/i,
  base:'corporate_office',segment:'office',booker:'Workplace manager',occasion:'In-office team days'},
 {key:'nonprofit',label:'Nonprofits & foundations',query:'nonprofit organization foundation',pattern:/\b(non-?profit|foundation|charities|charitable|united way|association)\b/i,
  base:'corporate_office',segment:'office',booker:'Development coordinator',occasion:'Board meetings and volunteer events'},
]
export function specialtyFor(account) {
 const segment=String(account.segment||'').replace(/_/g,' ')
 return (specialties.find(s=>s.key===account.segment||s.pattern.test(segment)) ||
  specialties.find(s=>s.pattern.test(account.name||'')))?.key
}
