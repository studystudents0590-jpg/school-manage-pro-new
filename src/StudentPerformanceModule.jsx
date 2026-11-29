import React,{useEffect,useMemo,useState} from 'react';
import {addDoc,collection,deleteDoc,doc,onSnapshot,query,serverTimestamp,updateDoc,where,setDoc} from 'firebase/firestore';
import {auth,db} from './firebase';
import {CLASS_LIST,getClassOptionsWithLegacy,getClassLabel} from './classSystem';

const card={background:'#fff',border:'1px solid #e2e8f0',borderRadius:12,padding:14,marginBottom:12};
const field={width:'100%',padding:9,border:'1px solid #cbd5e1',borderRadius:8,boxSizing:'border-box',background:'#fff'};
const btn={padding:'9px 13px',border:0,borderRadius:8,background:'#2457d6',color:'#fff',fontWeight:700,cursor:'pointer'};
const soft={...btn,background:'#eef2ff',color:'#1e40af'};
const danger={...btn,background:'#fee2e2',color:'#b91c1c'};
const today=()=>new Date().toISOString().slice(0,10);
const pct=v=>Math.max(0,Math.min(100,Number(v)||0));
const band=p=>p>=80?'Excellent':p>=60?'Good':p>=40?'Needs Improvement':p>=20?'Weak':'Very Weak';
const color=p=>p>=80?'#2563eb':p>=60?'#15803d':p>=40?'#ca8a04':'#dc2626';
const active=s=>!['inactive','left','transferred','deleted'].includes(String(s.status||'').toLowerCase())&&s.isActive!==false;
const normTopics=chapters=>(chapters||[]).flatMap((ch,ci)=>{const raw=Array.isArray(ch.topics)?ch.topics:String(ch.topics||'').split(/[,;\n]+/);return raw.map(x=>String(x||'').trim()).filter(Boolean).map((name,ti)=>({id:`${ci}_${ti}`,chapter:ch.title||`Chapter ${ci+1}`,chapterIndex:ci,topicIndex:ti,name}));});
export default function StudentPerformanceModule({schoolId:propSchoolId,schoolName:propSchoolName,profile,students=[],isTeacher=false,onBack,allSchoolsMode=false,schools=[]}){
 const [selectedSchoolId,setSelectedSchoolId]=useState(propSchoolId||'');
 const selectedSchool=schools.find(x=>x.id===selectedSchoolId);
 const schoolId=allSchoolsMode?selectedSchoolId:propSchoolId;
 const schoolName=allSchoolsMode?(selectedSchool?.name||''):propSchoolName;
 const [superStudents,setSuperStudents]=useState([]);
 const sourceStudents=allSchoolsMode?superStudents:students;
 const isAdmin=['schooladmin','superadmin'].includes(profile?.role);
 const teacherId=profile?.teacherId||'';
 const [sessions,setSessions]=useState([]),[sessionId,setSessionId]=useState('');
 const [subjects,setSubjects]=useState([]),[plans,setPlans]=useState([]),[teachers,setTeachers]=useState([]);
 const [entries,setEntries]=useState([]),[performanceRemarks,setPerformanceRemarks]=useState([]),[settings,setSettings]=useState(null);
 const [loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
 const [mode,setMode]=useState('class'),[className,setClassName]=useState(''),[subjectId,setSubjectId]=useState('');
 const [student,setStudent]=useState(null),[selectedSubject,setSelectedSubject]=useState(null),[chapterIndex,setChapterIndex]=useState(-1),[topicIndex,setTopicIndex]=useState(-1);
 const [period,setPeriod]=useState('daily'),[date,setDate]=useState(today()),[remarks,setRemarks]=useState(''),[showSettings,setShowSettings]=useState(false),[publish,setPublish]=useState({});
 const [filter,setFilter]=useState('all');
 useEffect(()=>{if(!allSchoolsMode&&propSchoolId)setSelectedSchoolId(propSchoolId);},[allSchoolsMode,propSchoolId]);
 useEffect(()=>{if(!allSchoolsMode||!schoolId){setSuperStudents([]);return;}return onSnapshot(query(collection(db,'students'),where('schoolId','==',schoolId)),snap=>setSuperStudents(snap.docs.map(d=>({id:d.id,...d.data()}))),e=>setError(e.message));},[allSchoolsMode,schoolId]);
 const assignedClasses=Array.isArray(profile?.classes)?profile.classes:[];
 const assignedSubjects=Array.isArray(profile?.subjects)?profile.subjects:[];
 useEffect(()=>{
  if(!schoolId){setLoading(false);setSubjects([]);setPlans([]);setEntries([]);setSessions([]);setTeachers([]);return;}
  setLoading(true);
  const un=[];
  un.push(onSnapshot(query(collection(db,'academicSessions'),where('schoolId','==',schoolId)),s=>{const r=s.docs.map(d=>({id:d.id,...d.data()}));setSessions(r);setSessionId(old=>old||r.find(x=>x.status==='Active')?.id||r[0]?.id||'');},e=>setError(e.message)));
  un.push(onSnapshot(isTeacher?query(collection(db,'schoolSubjects'),where('schoolId','==',schoolId),where('teacherIds','array-contains',teacherId)):query(collection(db,'schoolSubjects'),where('schoolId','==',schoolId)),s=>setSubjects(s.docs.map(d=>({id:d.id,...d.data()})).filter(x=>!x.configType)),e=>setError(e.message)));
  un.push(onSnapshot(isTeacher?query(collection(db,'syllabusPlans'),where('schoolId','==',schoolId),where('teacherIds','array-contains',teacherId)):query(collection(db,'syllabusPlans'),where('schoolId','==',schoolId)),s=>setPlans(s.docs.map(d=>({id:d.id,...d.data()}))),e=>setError(e.message)));
  if(!isTeacher){un.push(onSnapshot(query(collection(db,'studentPerformanceEntries'),where('schoolId','==',schoolId)),s=>{setEntries(s.docs.map(d=>({id:d.id,...d.data()})));setLoading(false);},e=>{setError(e.message);setLoading(false);}));}
  if(!isTeacher)un.push(onSnapshot(query(collection(db,'teachers'),where('schoolId','==',schoolId)),s=>setTeachers(s.docs.map(d=>({id:d.id,...d.data()}))),e=>setError(e.message)));
  un.push(onSnapshot(doc(db,'studentPerformanceSettings',schoolId),d=>setSettings(d.exists()?{id:d.id,...d.data()}:null),e=>setError(e.message)));
  return ()=>un.forEach(fn=>fn());
 },[schoolId,isTeacher]);
 // Teachers subscribe only to their assigned class + assigned subject combinations.
 useEffect(()=>{
  if(!schoolId||!isTeacher||!teacherId||!subjects.length){if(!isTeacher)setLoading(false);return;}
  const assigned=subjects.filter(x=>(x.teacherIds||[]).includes(teacherId)&&x.status!=='Disabled'&&assignedClasses.includes(x.className));
  if(!assigned.length){setEntries([]);setLoading(false);return;}
  const un=[];const cache=new Map();
  assigned.forEach(sub=>{const q=query(collection(db,'studentPerformanceEntries'),where('schoolId','==',schoolId),where('className','==',sub.className),where('subjectId','==',sub.id));un.push(onSnapshot(q,snap=>{snap.docs.forEach(d=>cache.set(d.id,{id:d.id,...d.data()}));setEntries([...cache.values()]);setLoading(false);},e=>{setError(e.message);setLoading(false);}));});
  return ()=>un.forEach(fn=>fn());
 },[schoolId,isTeacher,teacherId,subjects,assignedClasses]);
 useEffect(()=>{
  if(!schoolId){setPerformanceRemarks([]);return;}
  if(!isTeacher){
   const q=query(collection(db,'studentPerformanceRemarks'),where('schoolId','==',schoolId));
   return onSnapshot(q,s=>setPerformanceRemarks(s.docs.map(d=>({id:d.id,...d.data()}))),e=>setError(e.message));
  }
  // Teachers read remarks only for their own assigned subject/class combinations.
  const assigned=subjects.filter(sub=>(sub.teacherIds||[]).includes(teacherId)&&assignedClasses.includes(sub.className)&&sub.status!=='Disabled');
  if(!assigned.length){setPerformanceRemarks([]);return;}
  const cache=new Map();
  const un=assigned.map(sub=>onSnapshot(
   query(collection(db,'studentPerformanceRemarks'),where('schoolId','==',schoolId),where('className','==',sub.className),where('subjectId','==',sub.id)),
   snap=>{snap.docs.forEach(d=>cache.set(d.id,{id:d.id,...d.data()}));setPerformanceRemarks([...cache.values()]);},
   e=>setError(e.message)
  ));
  return ()=>un.forEach(stop=>stop());
 },[schoolId,isTeacher,subjects,teacherId,assignedClasses]);
 const classOptions=useMemo(()=>getClassOptionsWithLegacy([...CLASS_LIST,...sourceStudents.map(s=>s.className),...assignedClasses]).map(x=>x.value).filter(c=>!isTeacher||assignedClasses.includes(c)),[sourceStudents,assignedClasses,isTeacher]);
 useEffect(()=>{if(!className&&classOptions.length)setClassName(classOptions[0]);},[classOptions,className]);
 const visibleStudents=useMemo(()=>sourceStudents.filter(active).filter(s=>s.className===className),[sourceStudents,className]);
 const classSubjects=useMemo(()=>subjects.filter(s=>s.className===className&&s.status!=='Disabled'&&(!sessionId||s.sessionId===sessionId)&&(!isTeacher||((s.teacherIds||[]).includes(teacherId)||assignedSubjects.includes(s.subjectName)))),[subjects,className,sessionId,isTeacher,teacherId,assignedSubjects]);
 const visibleSubjects=useMemo(()=>mode==='subject'?classSubjects:classSubjects,[classSubjects,mode]);
 const entryFor=(sid,subid)=>entries.find(e=>e.studentId===sid&&e.subjectId===subid&&e.sessionId===sessionId);
 const planFor=sub=>plans.find(p=>p.subjectId===sub.id&&p.className===className&&p.sessionId===sessionId);
 const topicsFor=sub=>normTopics(planFor(sub)?.chapters||[]);
 const progressFor=(sid,sub)=>{const e=entryFor(sid,sub.id);const t=topicsFor(sub);if(!t.length)return 0;return Math.round(t.reduce((sum,x)=>sum+pct(e?.topicProgress?.[x.id]?.percent),0)/t.length);};
 const progressForClass=(sid,sub,classValue)=>{const e=entries.find(x=>x.studentId===sid&&x.subjectId===sub.id&&x.sessionId===sessionId);const plan=plans.find(x=>x.subjectId===sub.id&&x.className===classValue&&x.sessionId===sessionId);const t=normTopics(plan?.chapters||[]);return t.length?Math.round(t.reduce((a,x)=>a+pct(e?.topicProgress?.[x.id]?.percent),0)/t.length):0;};
 const overallFor=s=>classSubjects.length?Math.round(classSubjects.reduce((a,sub)=>a+progressFor(s.id,sub),0)/classSubjects.length):0;
 const currentEntry=student&&selectedSubject?entryFor(student.id,selectedSubject.id):null;
 const currentTopics=selectedSubject?topicsFor(selectedSubject):[];
 const currentPlan=selectedSubject?planFor(selectedSubject):null;
 const selectedChapter=currentPlan?.chapters?.[chapterIndex];
 const isAssigned=sub=>!isTeacher||((sub.teacherIds||[]).includes(teacherId)||assignedSubjects.includes(sub.subjectName));
 const canUpdate=sub=>isAdmin||(isTeacher&&isAssigned(sub));
 const saveTopic=async(sub,topic,patch)=>{
  if(!student||!canUpdate(sub))return;
  const old=entryFor(student.id,sub.id);
  const topicProgress={...(old?.topicProgress||{}),[topic.id]:{...(old?.topicProgress?.[topic.id]||{}),...patch,updatedAt:new Date().toISOString(),updatedBy:auth.currentUser?.uid||'',teacherName:teachers.find(t=>t.id===teacherId)?.name||profile?.displayName||profile?.name||'School Admin'}};
  const payload={schoolId,schoolName:schoolName||'',sessionId,studentId:student.id,studentName:student.name||'',className:student.className||'',section:student.section||'',subjectId:sub.id,subjectName:sub.subjectName,topicProgress,updatedAt:serverTimestamp(),updatedBy:auth.currentUser?.uid||'',updatedByName:teachers.find(t=>t.id===teacherId)?.name||profile?.displayName||profile?.name||'School Admin'};
  setBusy(true);setError('');
  try{if(old)await updateDoc(doc(db,'studentPerformanceEntries',old.id),payload);else await addDoc(collection(db,'studentPerformanceEntries'),{...payload,createdAt:serverTimestamp()});setNotice('Progress updated successfully.');}
  catch(e){setError(e.code==='permission-denied'?'Firestore Rules ne Performance update allow nahi kiya. Updated Rules publish karein.':e.message);}
  finally{setBusy(false);}
 };
 const saveRemark=async(sub,text,kind='teacher')=>{
  if(!student||!sub||!text.trim()||!canUpdate(sub))return;
  const row={schoolId,schoolName:schoolName||'',sessionId,studentId:student.id,studentName:student.name||'',className:student.className||'',section:student.section||'',subjectId:sub.id,subjectName:sub.subjectName,text:text.trim(),kind,by:auth.currentUser?.uid||'',byName:profile?.displayName||profile?.name||teachers.find(t=>t.id===teacherId)?.name||'School Admin',date,createdAt:serverTimestamp()};
  try{await addDoc(collection(db,'studentPerformanceRemarks'),row);setRemarks('');setNotice('Remark saved.');}catch(e){setError(e.code==='permission-denied'?'Firestore Rules ne remark save karne ki permission nahi di.':e.message);}
 };
 const removeRemark=async(remark)=>{if(!isAdmin)return;try{await deleteDoc(doc(db,'studentPerformanceRemarks',remark.id));}catch(e){setError(e.message);}};
 const currentRemarks=student&&selectedSubject?performanceRemarks.filter(r=>r.studentId===student.id&&r.subjectId===selectedSubject.id&&r.sessionId===sessionId):[];
 const groupRows=useMemo(()=>{const rows=sourceStudents.filter(active).filter(s=>s.className===className).map(s=>({student:s,percent:overallFor(s)}));return rows.filter(r=>filter==='all'||(filter==='good'?r.percent>=60:r.percent<60));},[sourceStudents,className,classSubjects,entries,filter]);
 const groupCounts=useMemo(()=>classOptions.map(c=>{const rows=sourceStudents.filter(active).filter(s=>s.className===c);const subs=subjects.filter(x=>x.className===c&&x.status!=='Disabled'&&(!sessionId||x.sessionId===sessionId));const values=rows.map(s=>({s,p:subs.length?Math.round(subs.reduce((a,x)=>a+progressForClass(s.id,x,c),0)/subs.length):0}));return {className:c,total:rows.length,good:values.filter(x=>x.p>=60).length,bad:values.filter(x=>x.p<60).length};}),[classOptions,sourceStudents,subjects,entries,sessionId,plans]);
 const publishSection=async(key,value)=>{const data={schoolId,schoolName:schoolName||'',sections:{...(settings?.sections||{}),[key]:value},updatedAt:serverTimestamp(),updatedBy:auth.currentUser?.uid||''};try{await setDoc(doc(db,'studentPerformanceSettings',schoolId),{...data,createdAt:settings?.createdAt||serverTimestamp()},{merge:true});setNotice('Parent visibility settings saved.');}catch(e){setError(e.message);}};
 const currentStudentProgress=student?classSubjects.map(sub=>({sub,percent:progressFor(student.id,sub)})):[];
 const openStudent=s=>{setStudent(s);setSelectedSubject(null);setChapterIndex(-1);setTopicIndex(-1);};
 const openSubject=sub=>{setSelectedSubject(sub);setChapterIndex(-1);setTopicIndex(-1);};
 const renderTable=(rows,sub=null)=> <div style={{overflowX:'auto'}}><table style={{width:'100%',borderCollapse:'collapse',fontSize:13}}><thead><tr><th style={{textAlign:'left',padding:9}}>Student</th>{(sub?[sub]:classSubjects).map(x=><th key={x.id} style={{padding:9}}>{x.subjectName}</th>)}<th>Overall</th></tr></thead><tbody>{rows.map(s=><tr key={s.id} onClick={()=>openStudent(s)} style={{borderTop:'1px solid #e2e8f0',cursor:'pointer'}}><td style={{padding:9,fontWeight:650}}>{s.name}<div style={{fontSize:11,color:'#64748b'}}>{s.admissionNo||''}</div></td>{(sub?[sub]:classSubjects).map(x=><td key={x.id} style={{padding:9,textAlign:'center',color:color(progressFor(s.id,x))}}>{progressFor(s.id,x)}%</td>)}<td style={{padding:9,textAlign:'center',fontWeight:700,color:color(overallFor(s))}}>{overallFor(s)}%</td></tr>)}</tbody></table></div>;
 const statusStyle={padding:'3px 7px',borderRadius:20,fontSize:11,background:'#eff6ff',color:'#1d4ed8'};
 return <section className="workspace">
  <div className="section-head"><div><h2>Student Performance & Progress</h2><p>Subjects come from Subjects & Syllabus; chapters and topics are read directly from the selected class, subject and academic session syllabus.</p></div><button onClick={onBack}>← Back</button></div>
  {error&&<p style={{color:'#b91c1c',background:'#fee2e2',padding:10,borderRadius:8}}>{error}</p>}{notice&&<p style={{color:'#166534',background:'#dcfce7',padding:10,borderRadius:8}}>{notice}</p>}
  {allSchoolsMode&&<div style={card}><h3>Super Admin — School Performance Access</h3><label style={{display:'block',fontWeight:650}}>Select School<select style={{...field,marginTop:6}} value={selectedSchoolId} onChange={e=>{setSelectedSchoolId(e.target.value);setStudent(null);setClassName('');setSubjectId('');setSessionId('');}}><option value=''>Choose a school</option>{schools.filter(x=>!x.legacy&&x.status==='Active').map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select></label><small style={{color:'#64748b'}}>Super Admin can open every active school separately. School data remains separated and is never mixed.</small></div>}
  <div style={{display:'flex',gap:8,flexWrap:'wrap',marginBottom:12}}><button style={mode==='class'?btn:soft} onClick={()=>{setMode('class');setStudent(null);}}>Class-wise</button><button style={mode==='subject'?btn:soft} onClick={()=>{setMode('subject');setStudent(null);}}>Subject-wise</button><button style={soft} onClick={()=>{setStudent(null);setFilter('good');}}>Good Students</button><button style={soft} onClick={()=>{setStudent(null);setFilter('bad');}}>Below 60%</button>{isAdmin&&<button style={soft} onClick={()=>setShowSettings(v=>!v)}>Parent Visibility</button>}</div>
  {(!allSchoolsMode||!!schoolId)&&<><div style={card}><div style={{display:'flex',gap:10,flexWrap:'wrap',alignItems:'end'}}><label style={{flex:1,minWidth:180}}>Class<select style={field} value={className} onChange={e=>{setClassName(e.target.value);setStudent(null);}}>{classOptions.map(c=><option key={c} value={c}>{getClassLabel(c)}</option>)}</select></label><label style={{flex:1,minWidth:180}}>Academic Session<select style={field} value={sessionId} onChange={e=>setSessionId(e.target.value)}>{sessions.map(s=><option key={s.id} value={s.id}>{s.name||s.sessionName||s.id}</option>)}</select></label></div></div>
  {showSettings&&isAdmin&&<div style={card}><h3>Parent Visibility — Section-wise Publish</h3>{['overall','subjects','chaptersTopics','homework','behaviour','attendance','remarks'].map(k=><label key={k} style={{display:'flex',justifyContent:'space-between',padding:8,borderBottom:'1px solid #e2e8f0'}}>{({overall:'Overall Progress',subjects:'Subject Progress',chaptersTopics:'Chapters & Topics',homework:'Homework',behaviour:'Behaviour',attendance:'Attendance',remarks:'Remarks'})[k]}<input type="checkbox" checked={!!settings?.sections?.[k]} onChange={e=>publishSection(k,e.target.checked)}/></label>)}</div>}
  {mode==='class'&&!student&&<div style={card}><h3>{getClassLabel(className)} — All Students</h3>{loading?'Loading...':renderTable(visibleStudents)}</div>}
  {mode==='subject'&&!student&&<><div style={card}><h3>{getClassLabel(className)} — Subjects</h3><div style={{display:'flex',gap:8,flexWrap:'wrap'}}>{visibleSubjects.map(s=><button key={s.id} style={subjectId===s.id?btn:soft} onClick={()=>setSubjectId(s.id)}>{s.subjectName}</button>)}</div></div>{subjectId&&<div style={card}><h3>{classSubjects.find(s=>s.id===subjectId)?.subjectName} — Students</h3>{renderTable(visibleStudents,classSubjects.find(s=>s.id===subjectId))}</div>}</>}
  {(filter!=='all')&&!student&&<div style={card}><h3>{filter==='good'?'Good Students (60% and above)':'Students below 60%'}</h3><div style={{overflowX:'auto'}}><table style={{width:'100%',borderCollapse:'collapse'}}><thead><tr><th>Class</th><th>Total</th><th>Good</th><th>Below 60%</th></tr></thead><tbody>{groupCounts.map(x=><tr key={x.className} onClick={()=>setClassName(x.className)}><td>{getClassLabel(x.className)}</td><td>{x.total}</td><td>{x.good}</td><td>{x.bad}</td></tr>)}</tbody></table></div><button style={soft} onClick={()=>setFilter('all')}>Show All Students</button></div>}
  {student&&<div style={card}><button style={soft} onClick={()=>setStudent(null)}>← Back to Students</button><h3>{student.name} — {getClassLabel(student.className)}</h3><p>Admission No: {student.admissionNo||'—'} · Overall: <b style={{color:color(overallFor(student))}}>{overallFor(student)}%</b> · {band(overallFor(student))}</p>
   <div style={{display:'flex',gap:8,flexWrap:'wrap',margin:'10px 0'}}>{currentStudentProgress.map(({sub,percent:p})=><button key={sub.id} style={soft} onClick={()=>openSubject(sub)}>{sub.subjectName}: {p}%</button>)}</div>
   {selectedSubject&&<div style={{border:'1px solid #dbeafe',borderRadius:10,padding:12,marginTop:10}}><button style={soft} onClick={()=>setSelectedSubject(null)}>← All Subjects</button><h4>{selectedSubject.subjectName} — Chapters & Topics</h4>{(currentPlan?.chapters||[]).map((ch,ci)=><div key={ci} style={{borderTop:'1px solid #e2e8f0',padding:'10px 0'}}><button style={{...soft,width:'100%',textAlign:'left'}} onClick={()=>setChapterIndex(chapterIndex===ci?-1:ci)}>{ch.title||`Chapter ${ci+1}`} · {normTopics([ch]).length} Topics · {(()=>{const ts=normTopics([ch]);return ts.length?Math.round(ts.reduce((a,t,ti)=>a+pct(currentEntry?.topicProgress?.[`${ci}_${ti}`]?.percent),0)/ts.length):0;})()}%</button>{chapterIndex===ci&&<div style={{padding:8}}>{normTopics([ch]).map((t,ti)=>{const real=currentTopics.findIndex(x=>x.chapter===t.chapter&&x.name===t.name);const value=currentEntry?.topicProgress?.[`${ci}_${ti}`]||{};return <div key={t.id} style={{borderBottom:'1px solid #e2e8f0',padding:'9px 0'}}><b>{String.fromCharCode(65+ti)}. {t.name}</b><div style={{display:'flex',gap:8,alignItems:'center',flexWrap:'wrap',marginTop:6}}><label style={{flex:'1 1 110px'}}>Student knows (%)<input type="number" min="0" max="100" style={field} defaultValue={value.percent??0} disabled={!canUpdate(selectedSubject)} onBlur={e=>{const n=pct(e.target.value);if(n!==pct(value.percent))saveTopic(selectedSubject,{...t,id:`${ci}_${ti}`},{percent:n,date,period});}}/></label><label style={{flex:'1 1 130px'}}>Status<select style={field} value={value.status||'Not Assessed'} disabled={!canUpdate(selectedSubject)} onChange={e=>saveTopic(selectedSubject,{...t,id:`${ci}_${ti}`},{status:e.target.value,date,period})}><option>Not Assessed</option><option>Understood</option><option>Needs Revision</option><option>Not Understood</option></select></label><span style={{color:color(value.percent||0),fontWeight:700}}>{band(value.percent||0)}</span></div>{value.updatedByName&&<small>Updated by {value.updatedByName} · {value.date||date}</small>}</div>})}</div>}</div>)}
    <h4>Remarks</h4><div style={{display:'flex',gap:8,flexWrap:'wrap'}}><input style={{...field,flex:1,minWidth:180}} placeholder="Add remark..." value={remarks} onChange={e=>setRemarks(e.target.value)}/><button style={btn} onClick={()=>saveRemark(selectedSubject,remarks,isAdmin?'admin':'teacher')}>Add Remark</button></div>{currentRemarks.map(r=><div key={r.id} style={{padding:8,borderBottom:'1px solid #e2e8f0'}}><b>{r.kind==='admin'?'School Admin':'Teacher'}:</b> {r.text}<small style={{display:'block',color:'#64748b'}}>{r.byName} · {r.date}</small>{isAdmin&&<button style={danger} onClick={()=>removeRemark(r)}>Delete</button>}</div>)}
   </div>}
  </div>}
  <div style={{...card,marginTop:12}}><h3>Update Period & Date</h3><div style={{display:'flex',gap:8,flexWrap:'wrap'}}><select style={{...field,maxWidth:180}} value={period} onChange={e=>setPeriod(e.target.value)}><option value="daily">Daily</option><option value="weekly">Weekly</option><option value="monthly">Monthly</option><option value="yearly">Yearly</option><option value="custom">Custom</option></select><input type="date" style={{...field,maxWidth:180}} value={date} onChange={e=>setDate(e.target.value)}/></div><small style={{color:'#64748b'}}>Every update stores user, date and timestamp. Previous topic progress remains available in Firestore history only when saved as a separate dated record; current topic value is latest.</small></div>
  {busy&&<p>Saving...</p>}</>}
  {allSchoolsMode&&!schoolId&&<div style={card}><b>Select a school above</b><p style={{color:'#64748b'}}>After selecting a school, its own classes, subjects and syllabus-based topics will load here.</p></div>}
 </section>;
}
