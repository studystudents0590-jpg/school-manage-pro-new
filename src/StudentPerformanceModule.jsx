import React,{useEffect,useMemo,useState} from 'react';
import {addDoc,collection,doc,onSnapshot,query,serverTimestamp,updateDoc,where} from 'firebase/firestore';
import {auth,db} from './firebase';
import {CLASS_LIST,getClassOptionsWithLegacy,getClassLabel} from './classSystem';

const card={background:'#fff',border:'1px solid #e2e8f0',borderRadius:12,padding:14,marginBottom:12};
const field={width:'100%',padding:10,border:'1px solid #cbd5e1',borderRadius:8,boxSizing:'border-box',background:'#fff'};
const primary={padding:'9px 14px',border:0,borderRadius:8,background:'#2457d6',color:'#fff',fontWeight:700,cursor:'pointer'};
const secondary={...primary,background:'#eef2ff',color:'#1e40af'};
const muted={...secondary,background:'#f1f5f9',color:'#334155'};
const active=s=>!['inactive','left','transferred','deleted'].includes(String(s.status||'').toLowerCase())&&s.isActive!==false;
const topicsOf=chapter=>{
 const raw=Array.isArray(chapter?.topics)?chapter.topics:String(chapter?.topics||'').split(/[,;\n]+/);
 return raw.map(x=>String(x||'').trim()).filter(Boolean);
};
const pct=v=>Math.max(0,Math.min(100,Number(v)||0));
const tone=p=>p>=80?'#15803d':p>=50?'#ca8a04':p>0?'#2563eb':'#94a3b8';
const Progress=({value})=><div style={{display:'flex',alignItems:'center',gap:8,minWidth:95}}><div style={{height:8,background:'#e2e8f0',borderRadius:20,overflow:'hidden',flex:1}}><div style={{height:'100%',width:`${value??0}%`,background:tone(value??0),borderRadius:20}}/></div><b style={{fontSize:12,color:value===null?'#64748b':tone(value),minWidth:36,textAlign:'right'}}>{value===null?'—':`${value}%`}</b></div>;

export default function StudentPerformanceModule({schoolId:propSchoolId,schoolName:propSchoolName,profile,students=[],isTeacher=false,onBack,allSchoolsMode=false,schools=[]}){
 const [selectedSchoolId,setSelectedSchoolId]=useState(propSchoolId||'');
 const schoolId=allSchoolsMode?selectedSchoolId:propSchoolId;
 const selectedSchool=schools.find(x=>x.id===selectedSchoolId);
 const schoolName=allSchoolsMode?(selectedSchool?.name||''):propSchoolName;
 const [remoteStudents,setRemoteStudents]=useState([]),[sessions,setSessions]=useState([]),[sessionId,setSessionId]=useState('');
 const [subjects,setSubjects]=useState([]),[plans,setPlans]=useState([]),[entries,setEntries]=useState([]);
 const [loading,setLoading]=useState(true),[error,setError]=useState(''),[notice,setNotice]=useState(''),[saving,setSaving]=useState('');
 const [mode,setMode]=useState('class'),[selectedClass,setSelectedClass]=useState('');
 const [selectedStudent,setSelectedStudent]=useState(null),[selectedSubject,setSelectedSubject]=useState(null),[selectedChapter,setSelectedChapter]=useState(null);
 const teacherId=profile?.teacherId||'';
 const assignedClasses=Array.isArray(profile?.classes)?profile.classes:[];
 const assignedSubjects=Array.isArray(profile?.subjects)?profile.subjects:[];
 const sourceStudents=allSchoolsMode?remoteStudents:students;
 useEffect(()=>{if(!allSchoolsMode&&propSchoolId)setSelectedSchoolId(propSchoolId);},[allSchoolsMode,propSchoolId]);
 useEffect(()=>{
  if(!allSchoolsMode||!schoolId){setRemoteStudents([]);return;}
  return onSnapshot(query(collection(db,'students'),where('schoolId','==',schoolId)),snap=>setRemoteStudents(snap.docs.map(d=>({id:d.id,...d.data()}))),e=>setError(e.message));
 },[allSchoolsMode,schoolId]);
 useEffect(()=>{
  if(!schoolId){setLoading(false);setSessions([]);setSubjects([]);setPlans([]);setEntries([]);return;}
  setLoading(true);setError('');
  const un=[];
  un.push(onSnapshot(query(collection(db,'academicSessions'),where('schoolId','==',schoolId)),snap=>{
   const rows=snap.docs.map(d=>({id:d.id,...d.data()}));setSessions(rows);
   setSessionId(old=>old&&rows.some(x=>x.id===old)?old:(rows.find(x=>x.status==='Active')?.id||rows[0]?.id||''));
  },e=>setError(e.message)));
  const subjectQuery=isTeacher?query(collection(db,'schoolSubjects'),where('schoolId','==',schoolId),where('teacherIds','array-contains',teacherId)):query(collection(db,'schoolSubjects'),where('schoolId','==',schoolId));
  un.push(onSnapshot(subjectQuery,snap=>setSubjects(snap.docs.map(d=>({id:d.id,...d.data()})).filter(x=>!x.configType)),e=>setError(e.message)));
  const planQuery=isTeacher?query(collection(db,'syllabusPlans'),where('schoolId','==',schoolId),where('teacherIds','array-contains',teacherId)):query(collection(db,'syllabusPlans'),where('schoolId','==',schoolId));
  un.push(onSnapshot(planQuery,snap=>setPlans(snap.docs.map(d=>({id:d.id,...d.data()}))),e=>setError(e.message)));
  if(!isTeacher){
   un.push(onSnapshot(query(collection(db,'studentPerformanceEntries'),where('schoolId','==',schoolId)),snap=>{setEntries(snap.docs.map(d=>({id:d.id,...d.data()})));setLoading(false);},e=>{setError(e.message);setLoading(false);}));
  }
  return ()=>un.forEach(fn=>fn());
 },[schoolId,isTeacher,teacherId]);
 useEffect(()=>{
  if(!schoolId||!isTeacher||!teacherId||!subjects.length){if(isTeacher){setEntries([]);setLoading(false);}return;}
  const assigned=subjects.filter(sub=>(sub.teacherIds||[]).includes(teacherId)&&sub.status!=='Disabled');
  if(!assigned.length){setEntries([]);setLoading(false);return;}
  const cache=new Map();
  const un=assigned.map(sub=>onSnapshot(query(collection(db,'studentPerformanceEntries'),where('schoolId','==',schoolId),where('className','==',sub.className),where('subjectId','==',sub.id)),snap=>{
   snap.docs.forEach(d=>cache.set(d.id,{id:d.id,...d.data()}));
   setEntries([...cache.values()]);setLoading(false);
  },e=>{setError(e.message);setLoading(false);}));
  return ()=>un.forEach(fn=>fn());
 },[schoolId,isTeacher,teacherId,subjects]);
 const classOptions=useMemo(()=>getClassOptionsWithLegacy([...CLASS_LIST,...sourceStudents.map(s=>s.className),...assignedClasses]).map(x=>x.value).filter(c=>!isTeacher||assignedClasses.includes(c)),[sourceStudents,assignedClasses,isTeacher]);
 const sessionSubjects=useMemo(()=>subjects.filter(s=>s.status!=='Disabled'&&(!sessionId||s.sessionId===sessionId)&&(!isTeacher||((s.teacherIds||[]).includes(teacherId)||assignedSubjects.includes(s.subjectName)))),[subjects,sessionId,isTeacher,teacherId,assignedSubjects]);
 const subjectsForClass=useMemo(()=>sessionSubjects.filter(s=>s.className===selectedClass),[sessionSubjects,selectedClass]);
 const studentsForClass=useMemo(()=>sourceStudents.filter(active).filter(s=>s.className===selectedClass),[sourceStudents,selectedClass]);
 const planFor=sub=>plans.find(p=>p.subjectId===sub.id&&p.className===sub.className&&p.sessionId===sessionId);
 const entryFor=(studentId,subjectId)=>entries.find(e=>e.studentId===studentId&&e.subjectId===subjectId&&e.sessionId===sessionId);
 const chapterRows=(sub,student)=>{
  const plan=planFor(sub);
  return (plan?.chapters||[]).map((chapter,index)=>{
   const topics=topicsOf(chapter);
   const entry=entryFor(student.id,sub.id);
   const completed=topics.filter((_,ti)=>entry?.topicProgress?.[`${index}_${ti}`]?.completed===true).length;
   return {chapter,index,topics,completed,total:topics.length,percent:topics.length?Math.round(completed/topics.length*100):null};
  });
 };
 const subjectPercent=(sub,student)=>{
  const rows=chapterRows(sub,student),total=rows.reduce((n,r)=>n+r.total,0),done=rows.reduce((n,r)=>n+r.completed,0);
  return total?Math.round(done/total*100):null;
 };
 const studentPercent=student=>{
  const rows=subjectsForClass.map(s=>({s,p:subjectPercent(s,student)})).filter(x=>x.p!==null);
  return rows.length?Math.round(rows.reduce((n,x)=>n+x.p,0)/rows.length):null;
 };
 const topicRows=(sub,chapter,student)=>{
  const entry=entryFor(student.id,sub.id);
  return topicsOf(chapter).map((name,topicIndex)=>{
   const id=`${(planFor(sub)?.chapters||[]).findIndex(x=>x===chapter)}_${topicIndex}`;
   const completed=entry?.topicProgress?.[id]?.completed===true;
   return {id,name,completed};
  });
 };
 const canUpdate=sub=>!isTeacher||((sub.teacherIds||[]).includes(teacherId)||assignedSubjects.includes(sub.subjectName))&&assignedClasses.includes(sub.className);
 const toggleTopic=async(sub,chapter,student,topic)=>{
  if(!canUpdate(sub)){setError('Aapko is class/subject ka progress update karne ki permission nahi hai.');return;}
  const key=`${(planFor(sub)?.chapters||[]).findIndex(x=>x===chapter)}_${topicsOf(chapter).indexOf(topic.name)}`;
  const old=entryFor(student.id,sub.id),oldTopic=old?.topicProgress?.[key]||{};
  const nextCompleted=oldTopic.completed!==true;
  const topicProgress={...(old?.topicProgress||{}),[key]:{completed:nextCompleted,percent:nextCompleted?100:0,updatedAt:new Date().toISOString(),updatedBy:auth.currentUser?.uid||profile?.uid||''}};
  const payload={schoolId,sessionId,studentId:student.id,studentName:student.name||'',className:student.className||selectedClass,section:student.section||'',subjectId:sub.id,subjectName:sub.subjectName||'',topicProgress,updatedAt:serverTimestamp(),updatedBy:auth.currentUser?.uid||profile?.uid||'',updatedByName:profile?.name||profile?.displayName||'Teacher'};
  setSaving(`${student.id}_${sub.id}_${key}`);setError('');setNotice('');
  try{
   if(old?.id)await updateDoc(doc(db,'studentPerformanceEntries',old.id),{topicProgress,updatedAt:serverTimestamp(),updatedBy:payload.updatedBy,updatedByName:payload.updatedByName});
   else await addDoc(collection(db,'studentPerformanceEntries'),{...payload,createdAt:serverTimestamp()});
   setNotice(`${topic.name}: ${nextCompleted?'Completed':'Pending'} save ho gaya.`);
  }catch(e){setError(e.code==='permission-denied'?'Firebase Rules ne progress save karne se roka. Student Performance ke liye teacher/admin write permission Rules mein allow honi chahiye.':e.message||'Progress save nahi hua.');}
  finally{setSaving('');}
 };
 const clearPath=()=>{setSelectedStudent(null);setSelectedSubject(null);setSelectedChapter(null);};
 const goBack=()=>{if(selectedChapter){setSelectedChapter(null);return;}if(selectedSubject){setSelectedSubject(null);return;}if(selectedStudent){setSelectedStudent(null);return;}setSelectedClass('');};
 const selectClass=c=>{setSelectedClass(c);clearPath();};
 const selectStudent=s=>{setSelectedStudent(s);setSelectedSubject(null);setSelectedChapter(null);};
 const selectSubject=s=>{setSelectedSubject(s);setSelectedChapter(null);};
 const breadcrumb=[selectedClass?getClassLabel(selectedClass):null,selectedStudent?.name,selectedSubject?.subjectName,selectedChapter?.chapter?.title].filter(Boolean);
 const renderProgress=value=><Progress value={value}/>;
 const studentSubjectRows=student=><div style={{display:'grid',gap:7,marginTop:9}}>{subjectsForClass.map(sub=><button key={sub.id} onClick={()=>{selectStudent(student);selectSubject(sub);}} style={{...muted,textAlign:'left',display:'grid',gridTemplateColumns:'minmax(0,1fr) minmax(100px,34%)',gap:10,alignItems:'center'}}><span><b>{sub.subjectName}</b><small style={{display:'block',fontWeight:400,color:'#64748b'}}>Chapters & Topics kholein →</small></span>{renderProgress(subjectPercent(sub,student))}</button>)}</div>;
 return <section className="workspace">
  <div className="section-head"><div><h2>Student Performance & Progress</h2><p>Class → Student → Subject → Chapter → Topic</p></div><button onClick={onBack}>← Back</button></div>
  {error&&<p style={{color:'#b91c1c',background:'#fee2e2',padding:10,borderRadius:8}}>{error}</p>}
  {notice&&<p style={{color:'#166534',background:'#dcfce7',padding:10,borderRadius:8}}>{notice}</p>}
  {allSchoolsMode&&<div style={card}><label style={{display:'block',fontWeight:650}}>Select School<select style={{...field,marginTop:6}} value={selectedSchoolId} onChange={e=>{setSelectedSchoolId(e.target.value);setSelectedClass('');clearPath();}}><option value="">Choose a school</option>{schools.filter(x=>!x.legacy&&x.status==='Active').map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select></label></div>}
  <div style={{display:'flex',gap:8,flexWrap:'wrap',marginBottom:12}}><button style={mode==='class'?primary:secondary} onClick={()=>{setMode('class');setSelectedClass('');clearPath();}}>Class-wise</button><button style={mode==='subject'?primary:secondary} onClick={()=>{setMode('subject');setSelectedClass('');clearPath();}}>Subject-wise</button></div>
  <div style={{...card,display:'flex',gap:10,alignItems:'center',flexWrap:'wrap'}}><label style={{flex:1,minWidth:170}}>Academic Session<select style={{...field,marginTop:5}} value={sessionId} onChange={e=>{setSessionId(e.target.value);setSelectedClass('');clearPath();}}>{sessions.map(s=><option key={s.id} value={s.id}>{s.name||s.sessionName||s.id}</option>)}</select></label>{breadcrumb.length>0&&<button style={muted} onClick={goBack}>← Back one level</button>}</div>
  {loading&&<p style={{color:'#64748b'}}>Loading performance data…</p>}
  {(!allSchoolsMode||schoolId)&&!selectedClass&&<div style={card}><h3 style={{marginTop:0}}>Select Class</h3><div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(105px,1fr))',gap:9}}>{classOptions.map(c=><button key={c} style={secondary} onClick={()=>selectClass(c)}>{getClassLabel(c)}</button>)}</div></div>}
  {selectedClass&&mode==='class'&&!selectedStudent&&<div style={card}><h3 style={{marginTop:0}}>{getClassLabel(selectedClass)} — All Students & Subjects</h3>{studentsForClass.length===0?<p style={{color:'#64748b'}}>Is class mein active students nahi mile.</p>:<div style={{display:'grid',gap:12}}>{studentsForClass.map(s=><div key={s.id} style={{border:'1px solid #e2e8f0',borderRadius:10,padding:10}}><button onClick={()=>selectStudent(s)} style={{...muted,width:'100%',textAlign:'left',display:'flex',justifyContent:'space-between',gap:10}}><b>{s.name||'Unnamed Student'}</b><span>{studentPercent(s)===null?'Overall —':`Overall ${studentPercent(s)}%`}</span></button>{studentSubjectRows(s)}</div>)}</div>}</div>}
  {selectedClass&&mode==='subject'&&!selectedSubject&&<div style={card}><h3 style={{marginTop:0}}>{getClassLabel(selectedClass)} — Select Subject</h3>{subjectsForClass.length===0?<p>No subjects found.</p>:<div style={{display:'grid',gap:8}}>{subjectsForClass.map(sub=><button key={sub.id} style={{...muted,textAlign:'left'}} onClick={()=>selectSubject(sub)}>{sub.subjectName}</button>)}</div>}</div>}
  {mode==='subject'&&selectedSubject&&!selectedStudent&&<div style={card}><h3 style={{marginTop:0}}>{getClassLabel(selectedClass)} — {selectedSubject.subjectName} — Students</h3>{studentsForClass.map(s=><button key={s.id} onClick={()=>selectStudent(s)} style={{...muted,width:'100%',textAlign:'left',marginBottom:7,display:'flex',justifyContent:'space-between',gap:10}}><b>{s.name}</b>{renderProgress(subjectPercent(selectedSubject,s))}</button>)}</div>}
  {selectedStudent&&!selectedSubject&&<div style={card}><h3 style={{marginTop:0}}>{selectedStudent.name} — Subjects</h3>{subjectsForClass.map(sub=><button key={sub.id} onClick={()=>selectSubject(sub)} style={{...muted,width:'100%',textAlign:'left',marginBottom:7,display:'flex',justifyContent:'space-between',gap:10}}><b>{sub.subjectName}</b>{renderProgress(subjectPercent(sub,selectedStudent))}</button>)}</div>}
  {selectedSubject&&!selectedChapter&&<div style={card}><h3 style={{marginTop:0}}>{selectedStudent?.name?`${selectedStudent.name} — `:''}{selectedSubject.subjectName} — Chapters</h3>{(planFor(selectedSubject)?.chapters||[]).length===0?<p style={{color:'#64748b'}}>Is subject ka syllabus chapter abhi Subjects & Syllabus mein add nahi hai.</p>:<div style={{display:'grid',gap:9}}>{chapterRows(selectedSubject,selectedStudent||studentsForClass[0]||{id:''}).map(row=><button key={`${row.index}-${row.chapter.title}`} onClick={()=>setSelectedChapter(row)} style={{...muted,textAlign:'left',display:'grid',gridTemplateColumns:'minmax(0,1fr) minmax(100px,35%)',gap:10,alignItems:'center'}}><span><b>{row.index+1}. {row.chapter.title}</b><small style={{display:'block',fontWeight:400,color:'#64748b'}}>{row.completed}/{row.total} topics completed</small></span>{renderProgress(row.percent)}</button>)}</div>}</div>}
  {selectedChapter&&selectedSubject&&<div style={card}><h3 style={{marginTop:0}}>{selectedStudent?.name?`${selectedStudent.name} — `:''}{selectedChapter.chapter.title} — Topics</h3>{!selectedStudent&&<p style={{color:'#64748b'}}>Student select karein to uske individual topic completion circles update kar sakein.</p>}{selectedStudent&&(selectedChapter.topics||[]).length===0?<p>No topics added in syllabus.</p>:selectedStudent&&<div style={{display:'grid',gap:9}}>{topicRows(selectedSubject,selectedChapter.chapter,selectedStudent).map(t=>{const key=`${selectedStudent.id}_${selectedSubject.id}_${t.id}`;return <button key={t.id} disabled={!!saving} onClick={()=>toggleTopic(selectedSubject,selectedChapter.chapter,selectedStudent,t)} style={{...muted,width:'100%',display:'flex',alignItems:'center',gap:10,textAlign:'left',opacity:saving===key?0.65:1}}><span style={{fontSize:22,color:t.completed?'#16a34a':'#94a3b8',lineHeight:1}}>{t.completed?'●':'○'}</span><span style={{flex:1}}>{t.name}</span><b style={{fontSize:12,color:t.completed?'#15803d':'#64748b'}}>{t.completed?'Completed':'Pending'}</b></button>})}</div>}</div>}
  {selectedStudent&&selectedSubject&&<div style={{...card,background:'#f8fafc'}}><b>{selectedStudent.name} · {selectedSubject.subjectName} Progress</b><div style={{marginTop:8}}>{renderProgress(subjectPercent(selectedSubject,selectedStudent))}</div></div>}
 </section>;
}
