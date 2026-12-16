// Shared by the website reader, both contact UIs and the Reoon boundary.
// Role mailboxes never qualify, even if an old saved result labeled one personal.
const roles = new Set(('info information hello hi business admin administration admissions office offices contact contacts contactus general inquiries enquiries inquiry enquiry support help helpdesk service services customerservice customer care reception frontdesk desk staff team owner manager administrator sales groups marketing event events bookings booking catering reservations orders order mail email media press jobs careers employment hr recruiting recruitment accounts accounting billing finance payments legal privacy webmaster security noreply donotreply postmaster feedback partnerships training education outreach community donations volunteer partners connect welcome scheduling appointments concierge communications operations development newsletter').split(' '))

export function sharedMailbox(email) {
  const local = String(email).trim().toLowerCase().split('@')[0].split('+')[0]
  return roles.has(local.replace(/[^a-z]/g,'')) ||
    local.split(/[._-]/).some(part => roles.has(part.replace(/\d+$/,'')))
}

export function personalForms(name) {
  const words=String(name).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/['’-]/g,'').trim().split(/\s+/)
  const first=words[0], last=words.at(-1)
  if(words.length<2 || ![first,last].every(w=>/^[a-z]{2,}$/.test(w)) ||
     words.some(w=>roles.has(w)||/^(university|department|school|studies|degree|program|hospital|management|company|college|faculty|science|technology|center|resources|group|firm|director|student)$/.test(w)))return {}
  return {'first.last':first+'.'+last,first_last:first+'_'+last,flast:first[0]+last,firstlast:first+last,'first-last':first+'-'+last}
}
