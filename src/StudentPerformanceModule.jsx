import React,{useEffect,useMemo,useState} from 'react';
import {collection,doc,onSnapshot,query,where,setDoc,serverTimestamp} from 'firebase/firestore';
import {db} from './firebase';
import {CLASS_LIST,getClassOptionsWithLegacy,getClassLabel} from './classSystem';

const card={background:'#fff',border:'1px solid #e2e8f0',borderRadius:12,padding:14,marginBottom:12};
const field={width:'100%',padding:10,border:'1px solid #cbd5e1',borderRadius:8,boxSizing:'border-box',background:'#fff'};
const primary={padding:'9px 14px',border:0,borderRadius:8,background:'#2457d6',color:'#fff',fontWeight:700,cursor:'pointer'};
const secondary={...primary,background:'#eef2ff',color:'#1e40af'};
const muted={...secondary,background:'#f1f5f9',color:'#334155'};
const pct=v=>Math.max(0,Math.min(100,Number(v)||0));
const active=s=>!['inactive','left','transferred','deleted'].includes(String(s.status||'').toLowerCase())&&s.isActive!==false;
const topicsOf=chapter=>{const raw=Array.isArray(chapter?.topics)?chapter.topics:String(chapter?.topics||'').split(/[,;\n]+/);return raw.map(x=>String(x||'').trim()).filter(Boolean);};
const tone=p=>p>=80?'#15803d':p>=60?'#ca8a04':p>0?'#dc2626':'#94a3b8';
const Progress=({value})=><div style={{display:'flex',alignItems:'center',gap:8,minWidth:90}}><div style={{height:8,background:'#e2e8f0',borderRadius:20,overflow:'hidden',flex:1}}><div style={{height:'100%',width:`${value??0}%`,background:tone(value??0),borderRadius:20}}/></div><b style={{fontSize:12,color:value===null?'#64748b':tone(value),minWidth:38,textAlign:'right'}}>{value===null?'—':`${value}%`}</b></div>;

export default function StudentPerformanceModule({schoolId:propSchoolId,schoolName:propSchoolName,profile,students=[],isTeacher=false,onBack,allSchoolsMode=false,schools=[]}){
 const [selectedSchoolId,setSelectedSchoolId]=useState(propSchoolId||'');
 const schoolId=allSchoolsMode?selectedSchoolId:propSchoolId;
 const selectedSchool=schools.find(x=>x.id===selectedSchoolId);
 const [remoteStudents,setRemoteStudents]=useState([]),[sessions,setSessions]=useState([]),[sessionId,setSessionId]=useState('');
 const [subjects,setSubjects]=useState([]),[plans,setPlans]=useState([]),[entries,setEntries]=useState([]);
 const [loading,setLoading]=useState(true),[error,setError]=useState(''),[notice,setNotice]=useState(''),[savingTopic,setSavingTopic]=useState('');
 const [mode,setMode]=useState('class'),[selectedClass,setSelectedClass]=useState('');
 const [selectedStudent,setSelectedStudent]=useState(null),[selectedSubject,setSelectedSubject]=useState(null),[selectedChapter,setSelectedChapter]=useState(null);
 const teacherId=profile?.teacherId||'';
 const assignedClasses=Array.isArray(profile?.classes)?profile.classes:[];
 const assignedSubjects=Array.isArray(profile?.subjects)?profile.subjects:[];
 const sourceStudents=allSchoolsMode?remoteStudents:students;
 useEffect(()=>{if(!allSchoolsMode&&propSchoolId)setSelectedSchoolId(propSchoolId);},[allSchoolsMode,propSchoolId]);
 useEffect(()=>{if(!allSchoolsMode||!schoolId){setRemoteStudents([]);return;}return onSnapshot(query(collection(db,'students'),where('schoolId','==',schoolId)),snap=>setRemoteStudents(snap.docs.map(d=>({id:d.id,...d.data()}))),e=>setError(e.message));},[allSchoolsMode,schoolId]);
 useEffect(()=>{
  if(!schoolId){setLoading(false);setSessions([]);setSubjects([]);setPlans([]);setEntries([]);return;}
  setLoading(true);setError('');const un=[];
  un.push(onSnapshot(query(collection(db,'academicSessions'),where('schoolId','==',schoolId)),snap=>{const rows=snap.docs.map(d=>({id:d.id,...d.data()}));setSessions(rows);setSessionId(old=>old&&rows.some(x=>x.id===old)?old:(rows.find(x=>x.status==='Active')?.id||rows[0]?.id||''));},e=>setError(e.message)));
  const subjectQuery=isTeacher?query(collection(db,'schoolSubjects'),where('schoolId','==',schoolId),where('teacherIds','array-contains',teacherId)):query(collection(db,'schoolSubjects'),where('schoolId','==',schoolId));
  un.push(onSnapshot(subjectQuery,snap=>setSubjects(snap.docs.map(d=>({id:d.id,...d.data()})).filter(x=>!x.configType)),e=>setError(e.message)));
  const planQuery=isTeacher?query(collection(db,'syllabusPlans'),where('schoolId','==',schoolId),where('teacherIds','array-contains',teacherId)):query(collection(db,'syllabusPlans'),where('schoolId','==',schoolId));
  un.push(onSnapshot(planQuery,snap=>setPlans(snap.docs.map(d=>({id:d.id,...d.data()}))),e=>setError(e.message)));
  if(!isTeacher)un.push(onSnapshot(query(collection(db,'studentPerformanceEntries'),where('schoolId','==',schoolId)),snap=>{setEntries(snap.docs.map(d=>({id:d.id,...d.data()})));setLoading(false);},e=>{setError(e.message);setLoading(false);}));
  return ()=>un.forEach(fn=>fn());
 },[schoolId,isTeacher,teacherId]);
 useEffect(()=>{
  if(!schoolId||!isTeacher||!teacherId||!subjects.length){if(!isTeacher)setLoading(false);return;}
  const assigned=subjects.filter(s=>(s.teacherIds||[]).includes(teacherId)&&s.status!=='Disabled'&&(!assignedClasses.length||assignedClasses.includes(s.className))&&(!assignedSubjects.length||assignedSubjects.includes(s.subjectName)||assignedSubjects.includes(s.id)));
  if(!assigned.length){setEntries([]);setLoading(false);return;}
  const cache=new Map();const un=assigned.map(sub=>onSnapshot(query(collection(db,'studentPerformanceEntries'),where('schoolId','==',schoolId),where('className','==',sub.className),where('subjectId','==',sub.id)),snap=>{snap.docs.forEach(d=>cache.set(d.id,{id:d.id,...d.data()}));setEntries([...cache.values()]);setLoading(false);},e=>{setError(e.message);setLoading(false);}));
  return ()=>un.forEach(fn=>fn());
 },[schoolId,isTeacher,teacherId,subjects,assignedClasses,assignedSubjects]);
 const classOptions=useMemo(()=>getClassOptionsWithLegacy([...CLASS_LIST,...sourceStudents.map(s=>s.className),...assignedClasses]).map(x=>x.value).filter(c=>!isTeacher||!assignedClasses.length||assignedClasses.includes(c)),[sourceStudents,assignedClasses,isTeacher]);
 const sessionSubjects=useMemo(()=>subjects.filter(s=>s.status!=='Disabled'&&(!sessionId||s.sessionId===sessionId)&&(!isTeacher||(s.teacherIds||[]).includes(teacherId)||assignedSubjects.includes(s.subjectName)||assignedSubjects.includes(s.id))),[subjects,sessionId,isTeacher,teacherId,assignedSubjects]);
 const subjectsForClass=sessionSubjects.filter(s=>s.className===selectedClass);
 const studentsForClass=sourceStudents.filter(active).filter(s=>s.className===selectedClass);
 const planFor=sub=>plans.find(p=>p.subjectId===sub.id&&p.className===sub.className&&p.sessionId===sessionId);
 const entryFor=(studentId,subjectId)=>entries.find(e=>e.studentId===studentId&&e.subjectId===subjectId&&e.sessionId===sessionId);
 const topicValue=(sub,student,chapterIndex,topicIndex)=>{const r=entryFor(student?.id,sub.id)?.topicProgress?.[`${chapterIndex}_${topicIndex}`];return r&&r.percent!==undefined?pct(r.percent):null;};
 const chapterPercent=(sub,student,chapter,index)=>{const ts=topicsOf(chapter);if(!ts.length)return null;const vals=ts.map((_,ti)=>topicValue(sub,student,index,ti));return vals.every(v=>v===null)?null:Math.round(vals.reduce((a,v)=>a+(v??0),0)/ts.length);};
 const subjectPercent=(sub,student)=>{const ch=planFor(sub)?.chapters||[];const all=ch.flatMap((c,ci)=>topicsOf(c).map((_,ti)=>topicValue(sub,student,ci,ti)));return !all.length||all.every(v=>v===null)?null:Math.round(all.reduce((a,v)=>a+(v??0),0)/all.length);};
 const studentPercent=student=>{const vals=subjectsForClass.map(s=>subjectPercent(s,student)).filter(v=>v!==null);return vals.length?Math.round(vals.reduce((a,b)=>a+b,0)/vals.length):null;};
 const resetDrill=()=>{setSelectedStudent(null);setSelectedSubject(null);setSelectedChapter(null);};
 const goBack=()=>{if(selectedChapter){setSelectedChapter(null);return;}if(selectedSubject&&selectedStudent){setSelectedSubject(null);return;}if(selectedSubject&&!selectedStudent){setSelectedSubject(null);return;}if(selectedStudent){setSelectedStudent(null);return;}setSelectedClass('');};
 const selectClass=c=>{setSelectedClass(c);resetDrill();};
 const openStudentSubject=(student,subject)=>{setSelectedStudent(student);setSelectedSubject(subject);setSelectedChapter(null);};
 const toggleTopic=async(sub,student,chapterIndex,topicIndex,name)=>{
  if(!isTeacher||!student?.id)return;const key=`${student.id}_${sub.id}_${chapterIndex}_${topicIndex}`;setSavingTopic(key);setError('');setNotice('');
  try{const existing=entryFor(student.id,sub.id);const topicProgress={...(existing?.topicProgress||{})};const old=topicProgress[`${chapterIndex}_${topicIndex}`];const complete=!(old?.completed===true||Number(old?.percent)===100);
   topicProgress[`${chapterIndex}_${topicIndex}`]={name,completed:complete,percent:complete?100:0,updatedAt:new Date().toISOString(),updatedBy:profile?.uid||profile?.teacherId||''};
   const ref=existing?doc(db,'studentPerformanceEntries',existing.id):doc(collection(db,'studentPerformanceEntries'));
   await setDoc(ref,{schoolId,sessionId,studentId:student.id,studentName:student.name||'',className:student.className||selectedClass,section:student.section||'',subjectId:sub.id,subjectName:sub.subjectName,topicProgress,updatedAt:serverTimestamp(),updatedBy:profile?.uid||profile?.teacherId||'',updatedByName:profile?.name||profile?.displayName||'' ,...(existing?{}:{createdAt:serverTimestamp()})},{merge:true});
   setNotice(`${name}: ${complete?'Completed':'Pending'} save ho gaya.`);
  }catch(e){setError(`Progress save nahi hua: ${e.message}`);}finally{setSavingTopic('');}
 };
 const breadcrumb=[selectedClass?getClassLabel(selectedClass):null,selectedStudent?.name,selectedSubject?.subjectName,selectedChapter?.title].filter(Boolean);
 const renderProgress=value=><Progress value={value}/>;
 const topicList=(sub,student,chapter,chapterIndex)=><div style={{display:'grid',gap:7}}>{topicsOf(chapter).map((name,ti)=>{const value=topicValue(sub,student,chapterIndex,ti);const done=value===100;const key=`${student?.id}_${sub.id}_${chapterIndex}_${ti}`;return <div key={`${chapterIndex}_${ti}`} style={{display:'flex',alignItems:'center',gap:10,padding:'8px 2px',borderBottom:'1px solid #f1f5f9'}}><button type="button" disabled={!isTeacher||savingTopic===key} onClick={()=>toggleTopic(sub,student,chapterIndex,ti,name)} title={isTeacher?'Mark complete / pending':'View progress'} style={{width:30,height:30,borderRadius:'50%',border:done?'2px solid #16a34a':'2px solid #94a3b8',background:done?'#dcfce7':'#fff',color:'#15803d',fontSize:18,fontWeight:800,cursor:isTeacher?'pointer':'default',flex:'0 0 30px'}}>{done?'✓':''}</button><span style={{flex:1}}>{name}</span><small style={{color:done?'#15803d':'#64748b',fontWeight:650}}>{done?'Completed':value===null?'Pending':'Pending'}</small></div>;})}</div>;
 return <section className="workspace">
  <div className="section-head"><div><h2>Student Performance & Progress</h2><p>Class → Student → Subject → Chapter → Topic</p></div><button onClick={onBack}>← Back</button></div>
  {error&&<p style={{color:'#b91c1c',background:'#fee2e2',padding:10,borderRadius:8,overflowWrap:'anywhere'}}>{error}</p>}{notice&&<p style={{color:'#166534',background:'#dcfce7',padding:10,borderRadius:8}}>{notice}</p>}
  {allSchoolsMode&&<div style={card}><label style={{display:'block',fontWeight:650}}>Select School<select style={{...field,marginTop:6}} value={selectedSchoolId} onChange={e=>{setSelectedSchoolId(e.target.value);setSelectedClass('');resetDrill();}}><option value="">Choose a school</option>{schools.filter(x=>!x.legacy&&x.status==='Active').map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select></label></div>}
  <div style={{display:'flex',gap:8,flexWrap:'wrap',marginBottom:12}}><button style={mode==='class'?primary:secondary} onClick={()=>{setMode('class');setSelectedClass('');resetDrill();}}>Class-wise</button><button style={mode==='subject'?primary:secondary} onClick={()=>{setMode('subject');setSelectedClass('');resetDrill();}}>Subject-wise</button></div>
  <div style={{...card,display:'flex',gap:10,alignItems:'center',flexWrap:'wrap'}}><label style={{flex:1,minWidth:170}}>Academic Session<select style={{...field,marginTop:5}} value={sessionId} onChange={e=>{setSessionId(e.target.value);setSelectedClass('');resetDrill();}}>{sessions.map(s=><option key={s.id} value={s.id}>{s.name||s.sessionName||s.id}</option>)}</select></label>{breadcrumb.length>0&&<button style={muted} onClick={goBack}>← Back one level</button>}</div>
  {loading&&<p style={{color:'#64748b'}}>Loading performance data…</p>}
  {(!allSchoolsMode||schoolId)&&!selectedClass&&<div style={card}><h3 style={{marginTop:0}}>Select Class</h3><div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(105px,1fr))',gap:9}}>{classOptions.map(c=><button key={c} style={secondary} onClick={()=>selectClass(c)}>{getClassLabel(c)}</button>)}</div></div>}
  {selectedClass&&mode==='class'&&!selectedStudent&&!selectedSubject&&<div style={card}><h3 style={{marginTop:0}}>{getClassLabel(selectedClass)} — All Students & Subjects</h3>{studentsForClass.length===0?<p style={{color:'#64748b'}}>Is class mein active students nahi mile.</p>:<div style={{display:'grid',gap:12}}>{studentsForClass.map(student=><div key={student.id} style={{border:'1px solid #e2e8f0',borderRadius:10,padding:11}}><div style={{display:'flex',justifyContent:'space-between',gap:8,alignItems:'center',marginBottom:8}}><b>{student.name||'Unnamed Student'}</b><small style={{color:'#64748b'}}>{student.admissionNo||student.rollNo||''}</small></div>{subjectsForClass.length===0?<small style={{color:'#64748b'}}>No subjects assigned.</small>:<div style={{display:'grid',gap:6}}>{subjectsForClass.map(sub=><button key={sub.id} onClick={()=>openStudentSubject(student,sub)} style={{...muted,textAlign:'left',display:'grid',gridTemplateColumns:'minmax(0,1fr) minmax(105px,38%)',gap:10,alignItems:'center',padding:'9px 10px'}}><span>{sub.subjectName} <small style={{display:'block',fontWeight:400,color:'#64748b'}}>Open chapters & topics →</small></span>{renderProgress(subjectPercent(sub,student))}</button>)}</div>}</div>)}</div>}</div>}
  {selectedClass&&mode==='subject'&&!selectedSubject&&<div style={card}><h3 style={{marginTop:0}}>{getClassLabel(selectedClass)} — Subjects</h3>{subjectsForClass.length===0?<p style={{color:'#64748b'}}>Is class ke liye subjects nahi mile.</p>:<div style={{display:'grid',gap:8}}>{subjectsForClass.map(sub=><button key={sub.id} style={{...muted,textAlign:'left'}} onClick={()=>{setSelectedSubject(sub);setSelectedStudent(null);setSelectedChapter(null);}}>{sub.subjectName}</button>)}</div>}</div>}
  {mode==='subject'&&selectedSubject&&!selectedStudent&&<div style={card}><h3 style={{marginTop:0}}>Students — {selectedSubject.subjectName}</h3>{studentsForClass.map(student=><button key={student.id} onClick={()=>{setSelectedStudent(student);setSelectedChapter(null);}} style={{...muted,width:'100%',textAlign:'left',marginBottom:7,display:'grid',gridTemplateColumns:'minmax(0,1fr) minmax(100px,38%)',gap:10,alignItems:'center'}}><span>{student.name}</span>{renderProgress(subjectPercent(selectedSubject,student))}</button>)}</div>}
  {selectedStudent&&selectedSubject&&!selectedChapter&&<div style={card}><h3 style={{marginTop:0}}>{selectedStudent.name} — {selectedSubject.subjectName}</h3><p style={{color:'#64748b',marginTop:0}}>Subject Progress: <b>{subjectPercent(selectedSubject,selectedStudent)===null?'Not updated':`${subjectPercent(selectedSubject,selectedStudent)}%`}</b></p>{(planFor(selectedSubject)?.chapters||[]).length===0?<p style={{color:'#64748b'}}>Is subject ka syllabus chapter abhi Subjects & Syllabus mein add nahi hai.</p>:<div style={{display:'grid',gap:8}}>{planFor(selectedSubject).chapters.map((chapter,index)=><button key={`${index}_${chapter.title}`} onClick={()=>setSelectedChapter({...chapter,index})} style={{...muted,textAlign:'left',display:'grid',gridTemplateColumns:'minmax(0,1fr) minmax(100px,38%)',gap:10,alignItems:'center'}}><span><b>{index+1}. {chapter.title}</b><small style={{display:'block',fontWeight:400,color:'#64748b'}}>{topicsOf(chapter).length} topics · Open topics →</small></span>{renderProgress(chapterPercent(selectedSubject,selectedStudent,chapter,index))}</button>)}</div>}</div>}
  {selectedStudent&&selectedSubject&&selectedChapter&&<div style={card}><h3 style={{marginTop:0}}>{selectedStudent.name} — {selectedSubject.subjectName}</h3><div style={{display:'flex',justifyContent:'space-between',gap:8,alignItems:'center',marginBottom:10}}><b>{selectedChapter.title}</b>{renderProgress(chapterPercent(selectedSubject,selectedStudent,selectedChapter,selectedChapter.index))}</div>{topicList(selectedSubject,selectedStudent,selectedChapter,selectedChapter.index)}{!isTeacher&&<small style={{color:'#64748b'}}>Teacher login se circles par click karke topic completion update ki ja sakti hai.</small>}</div>}
  {selectedClass&&mode==='class'&&!selectedStudent&&<p style={{fontSize:12,color:'#64748b'}}>Har student ke neeche uske apne subjects aur percentages hain. Kisi subject par click karke us student ke chapters aur topics kholein.</p>}
  {mode==='subject'&&selectedStudent&&selectedSubject&&!selectedChapter&&<p style={{fontSize:12,color:'#64748b'}}>Student ke chapter-wise aur topic-wise progress yahan alag-alag dikhegi.</p>}
 </section>;
}
