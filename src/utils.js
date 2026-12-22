export const MARKS={English:{correct:100/120,wrong:100/360},GK:{correct:100/120,wrong:100/360},Mathematics:{correct:1,wrong:1/3}};
export function scoreTest(test, questions, key = {}){
 let correct=0,wrong=0,unanswered=0,marks=0;
 const rule=MARKS[test.subject]||{correct:0,wrong:0};
 const byId=new Map(questions.map(q=>[q.id,q]));
 for(const qid of test.questionIds||[]){
  const q=byId.get(qid), chosen=test.answers?.[qid], right=key[qid] ?? q?.correctAnswer;
  if(!chosen){unanswered++;continue;}
  if(right && chosen===right){correct++;marks+=rule.correct;}
  else {wrong++;marks-=rule.wrong;}
 }
 return {correct,wrong,unanswered,marks:Number(marks.toFixed(2)),total:(test.questionIds||[]).length};
}
export function progressStats(progress){
 const vals=Object.values(progress); if(!vals.length)return {done:0,total:0,pct:0};
 const done=vals.filter(Boolean).length; return {done,total:vals.length,pct:Math.round(done/vals.length*100)};
}
export function parseAnswerKey(text){
 const out={};
 for(const line of text.split(/\r?\n/)){const m=line.trim().match(/^(?:Q)?\s*(\d+)\s*(?:[,;:=\t.\-]|(?:\s+))\s*([ABCD])$/i);if(m)out[m[1]]=m[2].toUpperCase();}
 return out;
}
export function uid(){return crypto.randomUUID?.()||`${Date.now()}-${Math.random().toString(16).slice(2)}`;}
