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

const DAY_NAMES=["Sunday","Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"];
const VALID_STATUSES=new Set(["present","partial","absent"]);

export function getLocalDateKey(date=new Date()){
 const y=date.getFullYear();
 const m=String(date.getMonth()+1).padStart(2,"0");
 const d=String(date.getDate()).padStart(2,"0");
 return `${y}-${m}-${d}`;
}

export function parseDateKey(dateKey){
 const m=typeof dateKey==="string"&&dateKey.match(/^(\d{4})-(\d{2})-(\d{2})$/);
 if(!m)return null;
 const dt=new Date(Number(m[1]),Number(m[2])-1,Number(m[3]));
 if(dt.getFullYear()!==Number(m[1])||dt.getMonth()!==Number(m[2])-1||dt.getDate()!==Number(m[3]))return null;
 return dt;
}

export function shiftDateKey(dateKey,deltaDays){
 const dt=parseDateKey(dateKey)||new Date();
 return getLocalDateKey(new Date(dt.getFullYear(),dt.getMonth(),dt.getDate()+deltaDays));
}

export function getWeekdayForDateKey(dateKey){
 const dt=parseDateKey(dateKey)||new Date();
 return DAY_NAMES[dt.getDay()];
}

export function formatShortDate(dateKey){
 const dt=parseDateKey(dateKey);
 if(!dt)return dateKey||"";
 return dt.toLocaleDateString(undefined,{weekday:"short",day:"numeric",month:"short"});
}

export function normalizeDailyLogs(raw){
 if(!raw||typeof raw!=="object"||Array.isArray(raw))return {};
 const out={};
 for(const [key,val] of Object.entries(raw)){
  if(!parseDateKey(key)||!val||typeof val!=="object"||Array.isArray(val))continue;
  const ratingNum=Number(val.rating);
  out[key]={
   status:VALID_STATUSES.has(val.status)?val.status:"",
   startedAt:typeof val.startedAt==="number"?val.startedAt:0,
   rating:Number.isFinite(ratingNum)&&ratingNum>=1&&ratingNum<=5?Math.round(ratingNum):0,
   completedSlotIds:Array.isArray(val.completedSlotIds)?[...new Set(val.completedSlotIds.filter(x=>typeof x==="string"))]:[],
   note:typeof val.note==="string"?val.note:"",
   updatedAt:typeof val.updatedAt==="number"?val.updatedAt:0,
  };
 }
 return out;
}

export function computeAttendanceStats(dailyLogs,todayKey=getLocalDateKey()){
 const logs=normalizeDailyLogs(dailyLogs);
 let presentCount=0,partialCount=0,absentCount=0,ratingSum=0,ratingCount=0;
 for(const entry of Object.values(logs)){
  if(entry.status==="present")presentCount++;
  else if(entry.status==="partial")partialCount++;
  else if(entry.status==="absent")absentCount++;
  if(entry.rating>=1&&entry.rating<=5){ratingSum+=entry.rating;ratingCount++;}
 }
 // Count consecutive Present/Partial days ending today (or yesterday if today isn't logged yet).
 let streak=0;
 const todayStatus=logs[todayKey]?.status;
 let cursor=(todayStatus==="present"||todayStatus==="partial")?todayKey:shiftDateKey(todayKey,-1);
 for(let i=0;i<365;i++){
  const st=logs[cursor]?.status;
  if(st==="present"||st==="partial"){streak++;cursor=shiftDateKey(cursor,-1);}
  else break;
 }
 const last14=[];
 for(let i=13;i>=0;i--){
  const key=shiftDateKey(todayKey,-i);
  last14.push({dateKey:key,status:logs[key]?.status||"",rating:logs[key]?.rating||0});
 }
 return {
  streak,
  presentCount,
  partialCount,
  absentCount,
  avgRating:ratingCount?Number((ratingSum/ratingCount).toFixed(1)):0,
  ratingCount,
  last14,
 };
}
