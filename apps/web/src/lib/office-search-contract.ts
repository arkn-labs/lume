export type OfficeSearchHit =
  | { kind:'client'|'associate'|'case'|'task'; id:string; label:string; href:string }
  | { kind:'process'; id:string; label:string; caseId:string; caseName:string; href:string }
  | { kind:'document'; documentKind:'file'|'page'|'draft'; id:string; label:string; href:string };
