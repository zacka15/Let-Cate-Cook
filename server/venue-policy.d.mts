export type Kind='open'|'approval'|'preferred'|'restricted'|'conflict'|'unknown'
export type Policy={kind:Kind,hits:{kind:Kind,quote:string,source:string}[]}
export function checkText(text:string):Policy