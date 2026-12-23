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
const MONTH_SHORT=["JAN","FEB","MAR","APR","MAY","JUN","JUL","AUG","SEP","OCT","NOV","DEC"];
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

export function diffDateKeys(fromKey,toKey){
 const a=parseDateKey(fromKey);
 const b=parseDateKey(toKey);
 if(!a||!b)return 0;
 const utcA=Date.UTC(a.getFullYear(),a.getMonth(),a.getDate());
 const utcB=Date.UTC(b.getFullYear(),b.getMonth(),b.getDate());
 return Math.round((utcB-utcA)/86400000);
}

export function formatBoxDate(dateKey){
 const dt=parseDateKey(dateKey);
 if(!dt)return {day:"",month:""};
 return {day:String(dt.getDate()),month:MONTH_SHORT[dt.getMonth()]};
}

export function isPastAutoAbsentCutoff(date=new Date()){
 return date.getHours()===23&&date.getMinutes()>=59;
}

export function getMsUntilNextAttendanceTick(date=new Date()){
 const target=new Date(date.getFullYear(),date.getMonth(),date.getDate(),23,59,0,50);
 if(date.getTime()>=target.getTime()){
  target.setDate(target.getDate()+1);
  target.setHours(0,0,0,50);
 }
 return Math.max(250,target.getTime()-date.getTime());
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
   autoMarked:Boolean(val.autoMarked),
   startedAt:typeof val.startedAt==="number"?val.startedAt:0,
   rating:Number.isFinite(ratingNum)&&ratingNum>=1&&ratingNum<=5?Math.round(ratingNum):0,
   completedSlotIds:Array.isArray(val.completedSlotIds)?[...new Set(val.completedSlotIds.filter(x=>typeof x==="string"))]:[],
   note:typeof val.note==="string"?val.note:"",
   updatedAt:typeof val.updatedAt==="number"?val.updatedAt:0,
  };
 }
 return out;
}

export function inferPreparationStartDate(dailyLogs,todayKey=getLocalDateKey()){
 const logs=normalizeDailyLogs(dailyLogs);
 const candidates=Object.entries(logs)
  .filter(([key,entry])=>key<=todayKey&&(Boolean(entry.status)||entry.startedAt>0))
  .map(([key])=>key)
  .sort();
 return candidates[0]||"";
}

export function applyAutoAbsent(dailyLogs,preparationStartDate,now=new Date()){
 const logs=normalizeDailyLogs(dailyLogs);
 if(!parseDateKey(preparationStartDate))return {logs,changed:false,markedDates:[]};
 const todayKey=getLocalDateKey(now);
 const totalDays=diffDateKeys(preparationStartDate,todayKey);
 if(totalDays<0)return {logs,changed:false,markedDates:[]};
 const includeToday=isPastAutoAbsentCutoff(now);
 const maxOffset=Math.min(3650,includeToday?totalDays:totalDays-1);
 const markedDates=[];
 const ts=now.getTime();
 for(let offset=0;offset<=maxOffset;offset++){
  const key=shiftDateKey(preparationStartDate,offset);
  const prev=logs[key];
  if(!prev?.status){
   logs[key]={
    status:"absent",
    autoMarked:true,
    startedAt:prev?.startedAt||0,
    rating:prev?.rating||0,
    completedSlotIds:prev?.completedSlotIds||[],
    note:prev?.note||"",
    updatedAt:ts,
   };
   markedDates.push(key);
  }
 }
 return {logs,changed:markedDates.length>0,markedDates};
}

export function computeAttendanceStats(dailyLogs,todayKey=getLocalDateKey(),preparationStartDate="",stripPage=null){
 const logs=normalizeDailyLogs(dailyLogs);
 const effectiveStart=parseDateKey(preparationStartDate)?preparationStartDate:inferPreparationStartDate(logs,todayKey);
 let presentCount=0,partialCount=0,absentCount=0,ratingSum=0,ratingCount=0;
 for(const [key,entry] of Object.entries(logs)){
  if(effectiveStart&&(key<effectiveStart||key>todayKey))continue;
  if(entry.status==="present")presentCount++;
  else if(entry.status==="partial")partialCount++;
  else if(entry.status==="absent")absentCount++;
  if(entry.rating>=1&&entry.rating<=5){ratingSum+=entry.rating;ratingCount++;}
 }
 // Count consecutive Present/Partial days ending today (or yesterday if today isn't logged yet).
 let streak=0;
 const todayStatus=logs[todayKey]?.status;
 let cursor=(todayStatus==="present"||todayStatus==="partial")?todayKey:shiftDateKey(todayKey,-1);
 for(let i=0;i<3650;i++){
  if(effectiveStart&&cursor<effectiveStart)break;
  const st=logs[cursor]?.status;
  if(st==="present"||st==="partial"){streak++;cursor=shiftDateKey(cursor,-1);}
  else break;
 }
 let last14=[];
 let prepDayNumber=0;
 let windowPage=0;
 let totalPages=1;
 let windowStartDay=0;
 let windowEndDay=0;
 if(effectiveStart){
  const elapsedDays=Math.max(0,diffDateKeys(effectiveStart,todayKey));
  prepDayNumber=elapsedDays+1;
  totalPages=Math.floor(elapsedDays/14)+1;
  windowPage=stripPage===null?totalPages-1:Math.max(0,Math.min(totalPages-1,stripPage));
  const startOffset=windowPage*14;
  windowStartDay=startOffset+1;
  windowEndDay=startOffset+14;
  for(let i=0;i<14;i++){
   const key=shiftDateKey(effectiveStart,startOffset+i);
   const isFuture=key>todayKey;
   const entry=logs[key];
   last14.push({
    dateKey:key,
    dayNumber:startOffset+i+1,
    status:isFuture?"":(entry?.status||""),
    autoMarked:Boolean(!isFuture&&entry?.autoMarked&&entry?.status==="absent"),
    isFuture,
    isToday:key===todayKey,
    rating:entry?.rating||0,
   });
  }
 }
 return {
  effectiveStart,
  prepDayNumber,
  windowPage,
  totalPages,
  windowStartDay,
  windowEndDay,
  streak,
  presentCount,
  partialCount,
  absentCount,
  avgRating:ratingCount?Number((ratingSum/ratingCount).toFixed(1)):0,
  ratingCount,
  last14,
 };
}
