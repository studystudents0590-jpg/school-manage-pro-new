import React,{useEffect,useMemo,useState} from 'react';
import {collection,doc,onSnapshot,query,where} from 'firebase/firestore';
import {db} from './firebase';
import {CLASS_LIST,getClassOptionsWithLegacy,getClassLabel} from './classSystem';

const card={background:'#fff',border:'1px solid #e2e8f0',borderRadius:12,padding:14,marginBottom:12};
const field={width:'100%',padding:10,border:'1px solid #cbd5e1',borderRadius:8,boxSizing:'border-box',background:'#fff'};
const primary={padding:'9px 14px',border:0,borderRadius:8,background:'#2457d6',color:'#fff',fontWeight:700,cursor:'pointer'};
const secondary={...primary,background:'#eef2ff',color:'#1e40af'};
const muted={...secondary,background:'#f1f5f9',color:'#475569'};
const pct=v=>Math.max(0,Math.min(100,Number(v)||0));
const active=s=>!['inactive','left','transferred','deleted'].includes(String(s.status||'').toLowerCase())&&s.isActive!==false;
const topicsOf=chapter=>{
 const raw=Array.isArray(chapter?.topics)?chapter.topics:String(chapter?.topics||'').split(/[,;\n]+/);
 return raw.map(x=>String(x||'').trim()).filter(Boolean);
};
const tone=p=>p>=80?'#15803d':p>=60?'#ca8a04':p>0?'#dc2626':'#94a3b8';
const status=p=>p===null?'Not updated':p>=80?'Good':p>=60?'Average':'Needs improvement';
const Progress=({value,empty=false})=><div style={{display:'flex',alignItems:'center',gap:8,minWidth:90}}><div style={{height:8,background:'#e2e8f0',borderRadius:20,overflow:'hidden',flex:1}}><div style={{height:'100%',width:`${value}%`,background:tone(empty?0:value),borderRadius:20}}/></div><b style={{fontSize:12,color:empty?'#64748b':tone(value),minWidth:34,textAlign:'right'}}>{empty?'—':`${value}%`}</b></div>;

export default function StudentPerformanceModule({schoolId:propSchoolId,schoolName:propSchoolName,profile,students=[],isTeacher=false,onBack,allSchoolsMode=false,schools=[]}){
 const [selectedSchoolId,setSelectedSchoolId]=useState(propSchoolId||'');
 const schoolId=allSchoolsMode?selectedSchoolId:propSchoolId;
 const selectedSchool=schools.find(x=>x.id===selectedSchoolId);
 const schoolName=allSchoolsMode?(selectedSchool?.name||''):propSchoolName;
 const [remoteStudents,setRemoteStudents]=useState([]),[sessions,setSessions]=useState([]),[sessionId,setSessionId]=useState('');
 const [subjects,setSubjects]=useState([]),[plans,setPlans]=useState([]),[entries,setEntries]=useState([]);
 const [loading,setLoading]=useState(true),[error,setError]=useState('');
 const [mode,setMode]=useState('class');
 const [selectedClass,setSelectedClass]=useState('');
 const [selectedStudent,setSelectedStudent]=useState(null);
 const [selectedSubject,setSelectedSubject]=useState(null);
 const [selectedChapter,setSelectedChapter]=useState(null);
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
  const subjectQuery=isTeacher
   ?query(collection(db,'schoolSubjects'),where('schoolId','==',schoolId),where('teacherIds','array-contains',teacherId))
   :query(collection(db,'schoolSubjects'),where('schoolId','==',schoolId));
  un.push(onSnapshot(subjectQuery,snap=>setSubjects(snap.docs.map(d=>({id:d.id,...d.data()})).filter(x=>!x.configType)),e=>setError(e.message)));
  const planQuery=isTeacher
   ?query(collection(db,'syllabusPlans'),where('schoolId','==',schoolId),where('teacherIds','array-contains',teacherId))
   :query(collection(db,'syllabusPlans'),where('schoolId','==',schoolId));
  un.push(onSnapshot(planQuery,snap=>setPlans(snap.docs.map(d=>({id:d.id,...d.data()}))),e=>setError(e.message)));
  const entryQuery=isTeacher
   ?query(collection(db,'studentPerformanceEntries'),where('schoolId','==',schoolId),where('updatedBy','==',profile?.uid||''))
   :query(collection(db,'studentPerformanceEntries'),where('schoolId','==',schoolId));
  // Teacher entry access is additionally constrained by Firestore Rules; assigned-subject listeners below are used instead.
  if(!isTeacher)un.push(onSnapshot(entryQuery,snap=>{setEntries(snap.docs.map(d=>({id:d.id,...d.data()})));setLoading(false);},e=>{setError(e.message);setLoading(false);}));
  return ()=>un.forEach(fn=>fn());
 },[schoolId,isTeacher,teacherId]);

 useEffect(()=>{
  if(!schoolId||!isTeacher||!teacherId||!subjects.length){if(!isTeacher)setLoading(false);return;}
  const assigned=subjects.filter(s=>(s.teacherIds||[]).includes(teacherId)&&s.status!=='Disabled'&&assignedClasses.includes(s.className));
  if(!assigned.length){setEntries([]);setLoading(false);return;}
  const cache=new Map();
  const un=assigned.map(sub=>onSnapshot(query(collection(db,'studentPerformanceEntries'),where('schoolId','==',schoolId),where('className','==',sub.className),where('subjectId','==',sub.id)),snap=>{
   snap.docs.forEach(d=>cache.set(d.id,{id:d.id,...d.data()}));setEntries([...cache.values()]);setLoading(false);
  },e=>{setError(e.message);setLoading(false);}));
  return ()=>un.forEach(fn=>fn());
 },[schoolId,isTeacher,teacherId,subjects,assignedClasses]);

 const classOptions=useMemo(()=>getClassOptionsWithLegacy([...CLASS_LIST,...sourceStudents.map(s=>s.className),...assignedClasses]).map(x=>x.value).filter(c=>!isTeacher||assignedClasses.includes(c)),[sourceStudents,assignedClasses,isTeacher]);
 const sessionSubjects=useMemo(()=>subjects.filter(s=>s.status!=='Disabled'&&(!sessionId||s.sessionId===sessionId)&&(!isTeacher||(s.teacherIds||[]).includes(teacherId)||assignedSubjects.includes(s.subjectName))),[subjects,sessionId,isTeacher,teacherId,assignedSubjects]);
 const subjectsForClass=useMemo(()=>sessionSubjects.filter(s=>s.className===selectedClass),[sessionSubjects,selectedClass]);
 const studentsForClass=useMemo(()=>sourceStudents.filter(active).filter(s=>s.className===selectedClass),[sourceStudents,selectedClass]);
 const planFor=sub=>plans.find(p=>p.subjectId===sub.id&&p.className===sub.className&&p.sessionId===sessionId);
 const entryFor=(studentId,subjectId)=>entries.find(e=>e.studentId===studentId&&e.subjectId===subjectId&&e.sessionId===sessionId);
 const topicRows=(sub,chapter,student)=>{
  const chapterIndex=(planFor(sub)?.chapters||[]).findIndex(x=>x===chapter);
  return topicsOf(chapter).map((name,topicIndex)=>{
   const topicId=`${chapterIndex}_${topicIndex}`;
   const record=entryFor(student.id,sub.id)?.topicProgress?.[topicId];
   const value=record&&record.percent!==undefined?pct(record.percent):null;
   return {id:topicId,name,percent:value};
  });
 };
 const chapterRows=(sub,student)=> (planFor(sub)?.chapters||[]).map((chapter,index)=>{
  const topics=topicsOf(chapter);
  const values=topics.map((_,ti)=>{
   const r=entryFor(student.id,sub.id)?.topicProgress?.[`${index}_${ti}`];
   return r&&r.percent!==undefined?pct(r.percent):null;
  });
  const updated=values.filter(v=>v!==null);
  return {chapter,index,topics,percent:updated.length?Math.round(updated.reduce((a,b)=>a+b,0)/values.length):null,updated:updated.length,total:values.length};
 });
 const subjectPercent=(sub,student)=>{
  const rows=chapterRows(sub,student).flatMap(r=>topicsOf(r.chapter).map((_,ti)=>{
   const rec=entryFor(student.id,sub.id)?.topicProgress?.[`${r.index}_${ti}`];
   return rec&&rec.percent!==undefined?pct(rec.percent):null;
  }));
  const done=rows.filter(x=>x!==null);
  return done.length?Math.round(done.reduce((a,b)=>a+b,0)/rows.length):null;
 };
 const studentPercent=student=>{
  const vals=subjectsForClass.map(s=>subjectPercent(s,student)).filter(v=>v!==null);
  return vals.length?Math.round(vals.reduce((a,b)=>a+b,0)/vals.length):null;
 };
 const goBack=()=>{
  if(selectedChapter!==null){setSelectedChapter(null);return;}
  if(selectedSubject){setSelectedSubject(null);return;}
  if(selectedStudent){setSelectedStudent(null);return;}
  setSelectedClass('');
 };
 const breadcrumb=[selectedClass?getClassLabel(selectedClass):null,selectedStudent?.name,selectedSubject?.subjectName,selectedChapter?.chapter?.title].filter(Boolean);
 const selectClass=c=>{setSelectedClass(c);setSelectedStudent(null);setSelectedSubject(null);setSelectedChapter(null);};
 const selectStudent=s=>{setSelectedStudent(s);setSelectedSubject(null);setSelectedChapter(null);};
 const selectSubject=s=>{setSelectedSubject(s);setSelectedChapter(null);};
 const panelTitle=selectedChapter?.chapter?.title||selectedSubject?.subjectName||selectedStudent?.name||(selectedClass?`${getClassLabel(selectedClass)} — Students`:'Select Class');
 const renderProgress=(value)=> <Progress value={value??0} empty={value===null}/>;

 return <section className="workspace">
  <div className="section-head"><div><h2>Student Performance & Progress</h2><p>Class → Student → Subject → Chapter → Topic</p></div><button onClick={onBack}>← Back</button></div>
  {error&&<p style={{color:'#b91c1c',background:'#fee2e2',padding:10,borderRadius:8}}>{error}</p>}
  {allSchoolsMode&&<div style={card}><label style={{display:'block',fontWeight:650}}>Select School<select style={{...field,marginTop:6}} value={selectedSchoolId} onChange={e=>{setSelectedSchoolId(e.target.value);setSelectedClass('');setSelectedStudent(null);setSelectedSubject(null);setSelectedChapter(null);}}><option value="">Choose a school</option>{schools.filter(x=>!x.legacy&&x.status==='Active').map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select></label></div>}
  <div style={{display:'flex',gap:8,flexWrap:'wrap',marginBottom:12}}><button style={mode==='class'?primary:secondary} onClick={()=>{setMode('class');setSelectedClass('');setSelectedStudent(null);setSelectedSubject(null);setSelectedChapter(null);}}>Class-wise</button><button style={mode==='subject'?primary:secondary} onClick={()=>{setMode('subject');setSelectedClass('');setSelectedStudent(null);setSelectedSubject(null);setSelectedChapter(null);}}>Subject-wise</button></div>
  <div style={{...card,display:'flex',gap:10,alignItems:'center',flexWrap:'wrap'}}><label style={{flex:1,minWidth:170}}>Academic Session<select style={{...field,marginTop:5}} value={sessionId} onChange={e=>{setSessionId(e.target.value);setSelectedClass('');setSelectedStudent(null);setSelectedSubject(null);setSelectedChapter(null);}}>{sessions.map(s=><option key={s.id} value={s.id}>{s.name||s.sessionName||s.id}</option>)}</select></label>{breadcrumb.length>0&&<button style={muted} onClick={goBack}>← Back one level</button>}</div>
  {loading&&<p style={{color:'#64748b'}}>Loading performance data…</p>}
  {(!allSchoolsMode||schoolId)&&!selectedClass&&<div style={card}><h3 style={{marginTop:0}}>{mode==='class'?'Select Class':'Select Class for Subject-wise Report'}</h3><div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(105px,1fr))',gap:9}}>{classOptions.map(c=><button key={c} style={secondary} onClick={()=>selectClass(c)}>{getClassLabel(c)}</button>)}</div></div>}
  {selectedClass&&!selectedStudent&&mode==='class'&&<div style={card}><h3 style={{marginTop:0}}>{getClassLabel(selectedClass)} — All Students</h3>{studentsForClass.length===0?<p style={{color:'#64748b'}}>Is class mein active students nahi mile.</p>:<div style={{display:'grid',gap:8}}>{studentsForClass.map(s=>{const p=studentPercent(s);return <button key={s.id} onClick={()=>selectStudent(s)} style={{...muted,textAlign:'left',display:'grid',gridTemplateColumns:'minmax(0,1fr) minmax(110px,35%)',gap:12,alignItems:'center'}}><span><b>{s.name||'Unnamed Student'}</b><small style={{display:'block',fontWeight:400,color:'#64748b'}}>{s.admissionNo||s.rollNo||''}</small></span>{renderProgress(p)}</button>;})}</div>}</div>}
  {selectedClass&&mode==='subject'&&!selectedSubject&&<div style={card}><h3 style={{marginTop:0}}>{getClassLabel(selectedClass)} — Subjects</h3>{subjectsForClass.length===0?<p style={{color:'#64748b'}}>Is class ke liye subjects nahi mile.</p>:<div style={{display:'grid',gap:8}}>{subjectsForClass.map(s=><button key={s.id} style={{...muted,textAlign:'left'}} onClick={()=>setSelectedSubject(s)}>{s.subjectName}</button>)}</div>}</div>}
  {selectedStudent&&!selectedSubject&&<div style={card}><h3 style={{marginTop:0}}>{selectedStudent.name} — Subjects</h3><p style={{color:'#64748b',marginTop:0}}>{getClassLabel(selectedClass)} · Overall {studentPercent(selectedStudent)===null?'Not updated':`${studentPercent(selectedStudent)}%`}</p>{subjectsForClass.length===0?<p>No subjects found for this class.</p>:<div style={{display:'grid',gap:9}}>{subjectsForClass.map(s=>{const p=subjectPercent(s,selectedStudent);return <button key={s.id} onClick={()=>selectSubject(s)} style={{...muted,textAlign:'left',display:'grid',gridTemplateColumns:'minmax(0,1fr) minmax(110px,38%)',gap:12,alignItems:'center'}}><b>{s.subjectName}</b>{renderProgress(p)}</button>;})}</div>}</div>}
  {selectedSubject&&!selectedChapter&&<div style={card}><h3 style={{marginTop:0}}>{selectedStudent?`${selectedStudent.name} — `:''}{selectedSubject.subjectName} — Chapters</h3>{!selectedStudent&&<p style={{color:'#64748b'}}>Subject-wise view · {getClassLabel(selectedClass)}</p>}{(planFor(selectedSubject)?.chapters||[]).length===0?<p style={{color:'#64748b'}}>Is subject ka syllabus chapter abhi Subjects & Syllabus mein add nahi hai.</p>:<div style={{display:'grid',gap:9}}>{chapterRows(selectedSubject,selectedStudent||studentsForClass[0]||{id:''}).map(row=><button key={`${row.index}-${row.chapter.title}`} onClick={()=>setSelectedChapter(row)} style={{...muted,textAlign:'left',display:'grid',gridTemplateColumns:'minmax(0,1fr) minmax(110px,38%)',gap:12,alignItems:'center'}}><span><b>{row.index+1}. {row.chapter.title}</b><small style={{display:'block',fontWeight:400,color:'#64748b'}}>{row.total} topics</small></span>{renderProgress(row.percent)}</button>)}</div>}</div>}
  {selectedChapter&&selectedSubject&&<div style={card}><h3 style={{marginTop:0}}>{selectedChapter.chapter.title} — Topics</h3><p style={{color:'#64748b',marginTop:0}}>{selectedStudent?.name||'Subject-wise class view'} · {selectedChapter.total} topics</p>{(selectedChapter.topics||[]).length===0?<p style={{color:'#64748b'}}>Is chapter mein topics add nahi hain.</p>:<div style={{display:'grid',gap:10}}>{topicRows(selectedSubject,selectedChapter.chapter,selectedStudent||studentsForClass[0]||{id:''}).map(t=><div key={t.id} style={{display:'grid',gridTemplateColumns:'minmax(0,1fr) minmax(110px,38%)',gap:12,alignItems:'center',padding:'8px 0',borderBottom:'1px solid #e2e8f0'}}><span>{t.name}</span>{renderProgress(t.percent)}</div>)}</div>}</div>}
  {mode==='subject'&&selectedSubject&&!selectedStudent&&<div style={card}><h3 style={{marginTop:0}}>Students — {selectedSubject.subjectName}</h3>{studentsForClass.map(s=><button key={s.id} onClick={()=>selectStudent(s)} style={{...muted,width:'100%',textAlign:'left',marginBottom:7,display:'flex',justifyContent:'space-between',gap:10}}><span>{s.name}</span>{renderProgress(subjectPercent(selectedSubject,s))}</button>)}</div>}
  {!loading&&selectedClass&&mode==='class'&&studentsForClass.length>0&&!selectedStudent&&<p style={{fontSize:12,color:'#64748b'}}>Student ko select karein. Uske subjects, chapters aur topics ki individual progress khulegi.</p>}
 </section>;
}
