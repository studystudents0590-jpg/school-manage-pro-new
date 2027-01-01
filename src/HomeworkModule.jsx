import React,{useEffect,useMemo,useState} from 'react';
import {addDoc,collection,deleteDoc,doc,getDoc,getDocs,onSnapshot,query,serverTimestamp,updateDoc,where} from 'firebase/firestore';
import {getDownloadURL,ref,uploadBytes} from 'firebase/storage';
import {auth,db,storage} from './firebase';
import {CLASS_LIST,getClassOptionsWithLegacy,getClassLabel,normalizeClassKey} from './classSystem';
import HomeworkCheckingModule from './HomeworkCheckingModule.jsx';

const field={width:'100%',padding:10,border:'1px solid #cbd5e1',borderRadius:9,boxSizing:'border-box',background:'#fff'};
const btn={padding:'10px 14px',border:0,borderRadius:9,background:'#2457d6',color:'#fff',fontWeight:700,cursor:'pointer'};
const soft={...btn,background:'#eef2ff',color:'#1e40af'};
const card={background:'#fff',border:'1px solid #e2e8f0',borderRadius:13,padding:14,marginBottom:12};
const split=(v)=>Array.isArray(v)?v:String(v||'').split(/[,;\n]+/).map(x=>x.trim()).filter(Boolean);
const err=e=>e?.code==='permission-denied'?'Firebase permission denied. Firestore/Storage rules must allow this school-scoped Homework operation.':e?.message||'Something went wrong.';
export default function HomeworkModule({schoolId,schoolName,profile,students=[],isTeacher=false,isParent=false,uid:authUid='',onBack}){
 const [assignments,setAssignments]=useState([]),[linked,setLinked]=useState(students||[]),[subs,setSubs]=useState([]),[teachers,setTeachers]=useState([]),[schoolSubjects,setSchoolSubjects]=useState([]),[activeSession,setActiveSession]=useState(null);
 const [loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
 const [tab,setTab]=useState(isParent?'My Homework':'Assignments'),[editing,setEditing]=useState(null),[selected,setSelected]=useState(null),[submissionText,setSubmissionText]=useState(''),[submissionFile,setSubmissionFile]=useState(null);
 const [form,setForm]=useState({title:'',className:'',section:'All Sections',subject:'',description:'',assignedDate:new Date().toISOString().slice(0,10),dueDate:'',attachmentUrl:'',attachmentName:''});
 const uid=auth.currentUser?.uid||authUid||'',isAdmin=profile?.role==='schooladmin'||profile?.role==='superadmin';
 const myTeacher=teachers.find(t=>t.id===profile?.teacherId)||profile||{};
 const teacherClasses=useMemo(()=>split(myTeacher.classes),[myTeacher.classes]);
 const assignedSubjectClasses=useMemo(()=>schoolSubjects.map(x=>String(x.className||'').trim()).filter(Boolean),[schoolSubjects]);
 const teacherClassKeys=useMemo(()=>new Set([...teacherClasses,...assignedSubjectClasses].map(normalizeClassKey)),[teacherClasses,assignedSubjectClasses]);
 // For Teachers, build the picker from the same schoolSubjects assignments
 // shown in Subjects & Syllabus. This also handles legacy values such as 7/7th.
 const classOptions=useMemo(()=>{
  if(!isTeacher)return getClassOptionsWithLegacy([...CLASS_LIST,...students.map(s=>s.className)]);
  const byKey=new Map();
  schoolSubjects.filter(x=>(x.status||'Active')==='Active').forEach(x=>{
   const key=normalizeClassKey(x.className);
   if(key&&!byKey.has(key))byKey.set(key,String(x.className));
  });
  teacherClasses.forEach(value=>{const key=normalizeClassKey(value);if(key&&!byKey.has(key))byKey.set(key,value);});
  return [...byKey.entries()].map(([,value])=>({value,label:getClassLabel(value)})).sort((a,b)=>{
   const ai=CLASS_LIST.indexOf(normalizeClassKey(a.value)),bi=CLASS_LIST.indexOf(normalizeClassKey(b.value));
   return (ai<0?999:ai)-(bi<0?999:bi);
  });
 },[students,teacherClasses,assignedSubjectClasses,isTeacher,schoolSubjects]);
 const subjects=useMemo(()=>{
  const rows=schoolSubjects.filter(x=>normalizeClassKey(x.className)===normalizeClassKey(form.className)&&(x.status||'Active')==='Active'&&(!activeSession||(!x.sessionId&&!x.sessionName)||x.sessionId===activeSession.id||x.sessionName===activeSession.name));
  return [...new Set(rows.map(x=>String(x.subjectName||'').trim()).filter(Boolean))];
 },[schoolSubjects,form.className,activeSession]);
 useEffect(()=>{
  if(!schoolId||isParent){setSchoolSubjects([]);setActiveSession(null);return;}
  const teacherId=profile?.teacherId||myTeacher?.id||'';
  if(isTeacher&&!teacherId&&!uid){setSchoolSubjects([]);return;}
  let unSubjects=[];
  const unSessions=onSnapshot(query(collection(db,'academicSessions'),where('schoolId','==',schoolId)),snap=>{
   const rows=snap.docs.map(d=>({id:d.id,...d.data()}));
   setActiveSession(rows.find(x=>x.status==='Active')||rows[0]||null);
  },e=>setError('Academic session: '+err(e)));
  if(isTeacher){
   // Load only this Teacher's explicitly assigned subjects across the school.
   // The two listeners support both the canonical teacher document ID link
   // and older Auth-UID links. Class/session filtering is local after the
   // secure school + assignment-constrained reads.
   const snapshots=new Map();
   const publish=()=>{
    const merged=[...new Map([...snapshots.values()].flat().map(row=>[row.id,row])).values()];
    setSchoolSubjects(merged.filter(x=>!x.configType&&(x.status||'Active')==='Active'));
    setError('');
   };
   if(teacherId){
    const qByTeacher=query(collection(db,'schoolSubjects'),where('schoolId','==',schoolId),where('teacherIds','array-contains',teacherId));
    unSubjects.push(onSnapshot(qByTeacher,snap=>{snapshots.set('teacherId',snap.docs.map(d=>({id:d.id,...d.data()})));publish();},e=>setError('Assigned subjects: '+err(e))));
   }
   if(uid){
    const qByUid=query(collection(db,'schoolSubjects'),where('schoolId','==',schoolId),where('teacherAuthUids','array-contains',uid));
    unSubjects.push(onSnapshot(qByUid,snap=>{snapshots.set('authUid',snap.docs.map(d=>({id:d.id,...d.data()})));publish();},e=>setError('Assigned subjects: '+err(e))));
   }
  }else{
   unSubjects.push(onSnapshot(query(collection(db,'schoolSubjects'),where('schoolId','==',schoolId)),snap=>{
    setSchoolSubjects(snap.docs.map(d=>({id:d.id,...d.data()})).filter(x=>!x.configType));
   },e=>setError('Subjects: '+err(e))));
  }
  return ()=>{unSubjects.forEach(fn=>fn());unSessions();};
 },[schoolId,isTeacher,isParent,profile?.teacherId,myTeacher?.id,uid]);
 useEffect(()=>{
  if(!schoolId){setAssignments([]);setLoading(false);return;}
  // Parent Portal passes the UID from App's onAuthStateChanged profile.
  // Never start a parent query until that authenticated UID is available.
  if(isParent&&!uid){setAssignments([]);setLoading(true);setError('');return;}
  setAssignments([]);setError('');setLoading(true);
  if(isTeacher&&!teacherClasses.length){setAssignments([]);setLoading(false);setError('Teacher profile mein assigned classes nahi mili hain. School Admin se class assignment check karwayein.');return;}
  if(isTeacher){
   // One equality-constrained listener per assigned class avoids a broad
   // school/class query that Firestore Rules cannot safely prove for teachers.
   const byClass=new Map();
   const unsubs=teacherClasses.map(className=>onSnapshot(
    query(collection(db,'homeworkAssignments'),where('schoolId','==',schoolId),where('className','==',className)),
    snap=>{
     byClass.set(className,snap.docs.map(d=>({id:d.id,...d.data()})));
     const merged=[...new Map([...byClass.values()].flat().map(a=>[a.id,a])).values()];
     setAssignments(merged.sort((a,b)=>(b.createdAt?.seconds||0)-(a.createdAt?.seconds||0)));
     setError('');setLoading(false);
    },e=>{setError('Homework assignments: '+err(e));setLoading(false);}
   ));
   return ()=>unsubs.forEach(fn=>fn());
  }
  const q=isParent
   ?query(collection(db,'homeworkAssignments'),where('schoolId','==',schoolId),where('parentUids','array-contains',uid),where('status','==','Active'))
   :query(collection(db,'homeworkAssignments'),where('schoolId','==',schoolId));
  return onSnapshot(q,s=>{
   setAssignments(s.docs.map(d=>({id:d.id,...d.data()})).sort((a,b)=>(b.createdAt?.seconds||0)-(a.createdAt?.seconds||0)));
   setError('');setLoading(false);
  },e=>{setError('Homework assignments: '+err(e));setLoading(false);});
 },[schoolId,isParent,isTeacher,uid,teacherClasses.join('|')]);
 useEffect(()=>{if(!schoolId||!isTeacher)return;
  // A teacher may read their own linked teacher document, but must not list
  // every teacher in the school. Use the permitted direct document read.
  const teacherId=profile?.teacherId;
  if(!teacherId){setTeachers([]);return;}
  let cancelled=false;
  getDoc(doc(db,'teachers',teacherId)).then(s=>{
   if(!cancelled)setTeachers(s.exists()?[{id:s.id,...s.data()}]:[]);
  }).catch(e=>{if(!cancelled)setError('Teacher profile: '+err(e));});
  return ()=>{cancelled=true;};
 },[schoolId,isTeacher,profile?.teacherId]);
 useEffect(()=>{if(isParent){const unique=new Map();(students||[]).forEach(st=>{if(st?.id)unique.set(st.id,st);});setLinked([...unique.values()]);}},[isParent,students]);
 useEffect(()=>{
  if(!schoolId){setSubs([]);return;}
  if(isParent){
   const uniqueStudents=[...new Map((students||[]).filter(x=>x?.id).map(x=>[x.id,x])).values()];
   if(!uid||!uniqueStudents.length){setSubs([]);return;}
   // Query each linked child separately so Firestore Rules can verify
   // schoolId, parentUid and the exact studentId for the parent.
   const unsubs=uniqueStudents.map(child=>{
    const q=query(collection(db,'homeworkSubmissions'),where('schoolId','==',child.schoolId||schoolId),where('parentUid','==',uid),where('studentId','==',child.id));
    return onSnapshot(q,snap=>{
     const rows=snap.docs.map(d=>({id:d.id,...d.data()}));
     setSubs(prev=>[...prev.filter(x=>x.studentId!==child.id),...rows].sort((a,b)=>(b.submittedAt?.seconds||0)-(a.submittedAt?.seconds||0)));
     setError('');
    },e=>setError('Homework submissions: '+err(e)));
   });
   return ()=>unsubs.forEach(fn=>fn());
  }
  if(isTeacher){
   if(!teacherClasses.length||!assignments.length){setSubs([]);return;}
   // Read submissions against each known assignment and its exact class.
   // This keeps every listener within the Teacher's permitted class scope.
   const byAssignment=new Map();
   const unsubs=assignments.map(assignment=>onSnapshot(
    query(collection(db,'homeworkSubmissions'),where('schoolId','==',schoolId),where('assignmentId','==',assignment.id),where('className','==',assignment.className)),
    snap=>{
     byAssignment.set(assignment.id,snap.docs.map(d=>({id:d.id,...d.data()})));
     const merged=[...new Map([...byAssignment.values()].flat().map(row=>[row.id,row])).values()];
     setSubs(merged.sort((a,b)=>(b.submittedAt?.seconds||0)-(a.submittedAt?.seconds||0)));
     setError('');
    },e=>setError('Homework submissions: '+err(e))
   ));
   return ()=>unsubs.forEach(fn=>fn());
  }
  const q=query(collection(db,'homeworkSubmissions'),where('schoolId','==',schoolId));
  return onSnapshot(q,snap=>{setSubs(snap.docs.map(d=>({id:d.id,...d.data()})).sort((a,b)=>(b.submittedAt?.seconds||0)-(a.submittedAt?.seconds||0)));setError('');},e=>setError('Homework submissions: '+err(e)));
 },[schoolId,isParent,isTeacher,uid,students,teacherClasses.join('|'),assignments.map(a=>`${a.id}:${a.className}`).join('|')]);
 const visibleAssignments=useMemo(()=>{
  if(isParent)return assignments.filter(a=>linked.some(s=>s.className===a.className&&(a.section==='All Sections'||!a.section||s.section===a.section)));
  // The teacher listener is already queried once per assigned class.
  // Do not apply a second subject filter here: teacherSubjects was never
  // defined, and subject rows are loaded only after a class is selected.
  if(isTeacher)return assignments.filter(a=>teacherClasses.includes(a.className));
  return assignments;
 },[assignments,linked,isParent,isTeacher,teacherClasses]);
 useEffect(()=>{if(form.subject&&!subjects.includes(form.subject))setForm(v=>({...v,subject:''}));},[subjects,form.subject]);
 const reset=()=>{setEditing(null);setForm({title:'',className:'',section:'All Sections',subject:'',description:'',assignedDate:new Date().toISOString().slice(0,10),dueDate:'',attachmentUrl:'',attachmentName:''});};
 const upload=async(file,folder)=>{
  if(!file)return null;
  if(file.size>10*1024*1024)throw new Error('File size must be 10 MB or less.');
  const safe=file.name.replace(/[^a-z0-9._-]/gi,'_');
  const path=`homework/${schoolId}/${folder}/${Date.now()}_${safe}`;
  const result=await uploadBytes(ref(storage,path),file);
  return {name:file.name,path};
 };
 const openAttachment=async(path,legacyUrl='')=>{
  try{
   const url=path?await getDownloadURL(ref(storage,path)):legacyUrl;
   if(!url)throw new Error('Attachment is not available.');
   window.open(url,'_blank','noopener,noreferrer');
  }catch(e){setError('Attachment open nahi hua: '+err(e));}
 };
 const saveAssignment=async e=>{
  e.preventDefault();if(!schoolId)return setError('Select a school first.');
  if(!form.title.trim()||!form.className||!form.subject||!form.description.trim()||!form.dueDate)return setError('Please fill all required homework details.');
  if(form.dueDate<form.assignedDate)return setError('Submission date cannot be earlier than assigned date.');
  if(isTeacher&&!teacherClassKeys.has(normalizeClassKey(form.className)))return setError('You can assign homework only to your assigned classes.');
  if(isTeacher&&!subjects.includes(form.subject))return setError('You can assign homework only for your assigned subjects in this class.');
  setBusy(true);setError('');setNotice('');
  try{
   const file=document.getElementById('homework-assignment-file')?.files?.[0];
   const rosterQuery=isTeacher
    ?query(collection(db,'students'),where('schoolId','==',schoolId),where('className','==',form.className))
    :query(collection(db,'students'),where('schoolId','==',schoolId));
   const rosterSnap=await getDocs(rosterQuery);
   const roster=rosterSnap.docs.map(d=>({id:d.id,...d.data()}));
   const parentUids=[...new Set(roster.filter(st=>String(st.className||'').trim()===String(form.className||'').trim()&&(form.section==='All Sections'||!form.section||String(st.section||'').trim()===String(form.section||'').trim())&&st.parentUid).map(st=>st.parentUid))];
   const data={schoolId,schoolName:schoolName||profile?.schoolName||'',title:form.title.trim(),className:form.className,section:form.section,subject:form.subject,description:form.description.trim(),assignedDate:form.assignedDate,dueDate:form.dueDate,attachmentUrl:form.attachmentUrl||'',attachmentPath:editing?.attachmentPath||'',attachmentName:form.attachmentName||'',parentUids,createdBy:uid,createdByName:profile?.displayName||profile?.name||'School Staff',createdByRole:isTeacher?'teacher':'admin',updatedAt:serverTimestamp()};
   let assignmentId=editing?.id;
   if(editing)await updateDoc(doc(db,'homeworkAssignments',assignmentId),data);
   else {const created=await addDoc(collection(db,'homeworkAssignments'),{...data,status:'Active',createdAt:serverTimestamp()});assignmentId=created.id;}
   if(file){
    const attachment=await upload(file,`assignments/${assignmentId}`);
    await updateDoc(doc(db,'homeworkAssignments',assignmentId),{attachmentPath:attachment.path,attachmentUrl:'',attachmentName:attachment.name,updatedAt:serverTimestamp()});
   }
   setNotice(editing?'Homework updated.':'Homework assigned successfully.');reset();setTab('Assignments');
  }catch(e){setError('Homework save nahi hua: '+err(e));}finally{setBusy(false);}
 };
 const startEdit=a=>{setEditing(a);setForm({title:a.title||'',className:a.className||'',section:a.section||'All Sections',subject:a.subject||'',description:a.description||'',assignedDate:a.assignedDate||'',dueDate:a.dueDate||'',attachmentUrl:a.attachmentUrl||'',attachmentName:a.attachmentName||''});setTab('Create Homework');};
 const shareWhatsApp=a=>{
  const msg=`${schoolName||a.schoolName||'School'}\nHOMEWORK\nTitle: ${a.title}\nClass: ${getClassLabel(a.className)} ${a.section==='All Sections'?'':a.section}\nSubject: ${a.subject}\nAssigned: ${a.assignedDate}\nSubmission Date: ${a.dueDate}\n\n${a.description}${a.attachmentUrl?'\nAttachment: '+a.attachmentUrl:''}`;
  window.open(`https://wa.me/?text=${encodeURIComponent(msg)}`,'_blank','noopener,noreferrer');
 };
 const submitHomework=async e=>{
  e.preventDefault();if(!selected)return;
  const child=linked.find(s=>s.id===selected.studentId)||students.find(s=>s.id===selected.studentId);
  if(!child)return setError('Linked student record not found.');
  setBusy(true);setError('');setNotice('');
  try{
   let attachment={url:'',name:''};if(submissionFile)attachment=await upload(submissionFile,`submissions/${selected.id}/${child.id}`);
   const old=subs.find(x=>x.assignmentId===selected.id&&x.studentId===child.id);
   const data={schoolId,assignmentId:selected.id,assignmentTitle:selected.title,studentId:child.id,studentName:child.name||'',admissionNo:child.admissionNo||'',className:child.className||'',section:child.section||'',parentUid:uid,text:submissionText.trim(),attachmentUrl:'',attachmentPath:attachment.path||old?.attachmentPath||'',attachmentName:attachment.name||old?.attachmentName||'',status:'Submitted',submittedAt:serverTimestamp(),updatedAt:serverTimestamp()};
   if(old)await updateDoc(doc(db,'homeworkSubmissions',old.id),data);else await addDoc(collection(db,'homeworkSubmissions'),data);
   setNotice('Homework submitted successfully.');setSelected(null);setSubmissionText('');setSubmissionFile(null);
  }catch(e){setError('Submission failed: '+err(e));}finally{setBusy(false);}
 };
 const markSubmission=async(s,status)=>{setBusy(true);setError('');try{await updateDoc(doc(db,'homeworkSubmissions',s.id),{status,checkedBy:uid,checkedByName:profile?.displayName||profile?.name||'Teacher',checkedAt:serverTimestamp()});setNotice(`Submission marked ${status}.`);}catch(e){setError(err(e));}finally{setBusy(false);}};
 const remove=async a=>{if(!window.confirm(`Delete homework "${a.title}"? Existing submissions will remain in history.`))return;try{await deleteDoc(doc(db,'homeworkAssignments',a.id));setNotice('Homework deleted. Submission history is retained.');}catch(e){setError(err(e));}};
 const myChildren=isParent?linked:students;
 const assignmentSubs=a=>subs.filter(s=>s.assignmentId===a.id);
 const assignmentCard=a=><article key={a.id} style={card}>
  <div style={{display:'flex',justifyContent:'space-between',gap:10,flexWrap:'wrap'}}><div><span style={{fontSize:12,color:'#64748b'}}>{getClassLabel(a.className)} · {a.section||'All Sections'} · {a.subject}</span><h3 style={{margin:'5px 0'}}>{a.title}</h3></div><span style={{fontSize:12,fontWeight:700,color:a.status==='Active'?'#047857':'#64748b'}}>{a.status||'Active'}</span></div>
  <p style={{whiteSpace:'pre-wrap',margin:'8px 0'}}>{a.description}</p>
  <div style={{fontSize:13,color:'#64748b'}}>Assigned: {a.assignedDate||'—'} · Submit by: <b>{a.dueDate||'—'}</b></div>
  {(a.attachmentPath||a.attachmentUrl)&&<p><button type="button" style={soft} onClick={()=>openAttachment(a.attachmentPath,a.attachmentUrl)}>📎 {a.attachmentName||'Open attachment'}</button></p>}
  {!isParent&&!isTeacher&&<div style={{fontSize:13,marginTop:8}}>Submissions: {assignmentSubs(a).length}</div>}
  <div style={{display:'flex',gap:8,flexWrap:'wrap',marginTop:12}}>
   <button style={soft} onClick={()=>shareWhatsApp(a)}>Share on WhatsApp</button>
   {isParent&&myChildren.filter(s=>s.className===a.className&&(a.section==='All Sections'||!a.section||s.section===a.section)).map(ch=><button key={ch.id} style={btn} onClick={()=>{setSelected({...a,studentId:ch.id});setSubmissionText('');setSubmissionFile(null);}}>Submit for {ch.name}</button>)}
   {!isParent&&<button style={soft} onClick={()=>setTab(`Submissions:${a.id}`)}>View Submissions ({assignmentSubs(a).length})</button>}
   {!isParent&&(isAdmin||isTeacher)&&<><button style={soft} onClick={()=>startEdit(a)}>Edit</button>{isAdmin&&<button style={{...soft,color:'#b91c1c'}} onClick={()=>remove(a)}>Delete</button>}</>}
  </div>
 </article>;
 if(!schoolId)return <section className="workspace"><button className="back" onClick={onBack}>← Back</button><p className="pending">Please select a school first.</p></section>;
 const submissionView=tab.startsWith('Submissions:')?assignments.find(a=>a.id===tab.split(':')[1]):null;
 return <section className="workspace">
  <div className="section-head"><div><h2>📖 Homework Management</h2><p>{schoolName||profile?.schoolName||'School'} · Assign, share, submit and check homework</p></div><button className="back" onClick={onBack}>← Back</button></div>
  {error&&<div className="pending" style={{background:'#fee2e2',color:'#991b1b'}}>{error}</div>}{notice&&<div className="pending" style={{background:'#dcfce7',color:'#166534'}}>{notice}</div>}
  <div style={{display:'flex',gap:8,flexWrap:'wrap',margin:'14px 0'}}>{(isParent?['My Homework']:['Assignments',...((isAdmin||isTeacher)?['Create Homework','Homework Checking']:[])]).map(t=><button key={t} style={tab===t?btn:soft} onClick={()=>{setTab(t);setError('');}}>{t}</button>)}</div>
  {tab==='Homework Checking'&&(isAdmin||isTeacher)&&<HomeworkCheckingModule schoolId={schoolId} schoolName={schoolName||profile?.schoolName||''} profile={profile} students={students} isTeacher={isTeacher} availableSubjects={schoolSubjects}/>}
  {loading?<p>Loading homework…</p>:null}
  {(tab==='Assignments'||tab==='My Homework')&&!loading&&<>{visibleAssignments.length?visibleAssignments.map(assignmentCard):<div className="pending">No homework found for this class yet.</div>}</>}
  {tab==='Create Homework'&&(isAdmin||isTeacher)&&<form onSubmit={saveAssignment} style={{...card,display:'grid',gap:12}}>
   <h3>{editing?'Edit Homework':'Create New Homework'}</h3>
   <label>Homework Title<input required style={field} value={form.title} onChange={e=>setForm(v=>({...v,title:e.target.value}))} placeholder="e.g. Chapter 3 – Exercise"/></label>
   <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(170px,1fr))',gap:10}}>
    <label>Class<select required style={field} value={form.className} onChange={e=>setForm(v=>({...v,className:e.target.value,subject:''}))}><option value="">Select Class</option>{classOptions.map(c=><option key={c.value} value={c.value} disabled={isTeacher&&teacherClasses.length>0&&!teacherClasses.includes(c.value)}>{c.label}</option>)}</select></label>
    <label>Section<select style={field} value={form.section} onChange={e=>setForm(v=>({...v,section:e.target.value}))}><option>All Sections</option>{[...new Set(students.filter(s=>s.className===form.className).map(s=>s.section).filter(Boolean))].map(s=><option key={s}>{s}</option>)}</select></label>
    <label>Subject<select required style={field} value={form.subject} onChange={e=>setForm(v=>({...v,subject:e.target.value}))}><option value="">Select Subject</option>{subjects.map(s=><option key={s}>{s}</option>)}</select></label>
    <label>Assigned Date<input required type="date" style={field} value={form.assignedDate} onChange={e=>setForm(v=>({...v,assignedDate:e.target.value}))}/></label>
    <label>Submission Date<input required type="date" style={field} value={form.dueDate} onChange={e=>setForm(v=>({...v,dueDate:e.target.value}))}/></label>
   </div>
   <label>Homework Details / Instructions<textarea required rows="5" style={field} value={form.description} onChange={e=>setForm(v=>({...v,description:e.target.value}))} placeholder="Write homework clearly…"/></label>
   <label>Attach Photo / PDF / Document (Max 10 MB)<input id="homework-assignment-file" type="file" accept="image/*,.pdf,.doc,.docx" style={field}/>{form.attachmentName&&<small>Current: {form.attachmentName}</small>}</label>
   <div style={{display:'flex',gap:8,flexWrap:'wrap'}}><button disabled={busy} style={btn}>{busy?'Saving…':editing?'Update Homework':'Assign Homework'}</button><button type="button" style={soft} onClick={reset}>Clear</button></div>
  </form>}
  {submissionView&&<div style={card}><h3>Submissions – {submissionView.title}</h3>{assignmentSubs(submissionView).length?assignmentSubs(submissionView).map(s=><div key={s.id} style={{borderTop:'1px solid #e2e8f0',padding:'12px 0'}}><b>{s.studentName}</b> · {getClassLabel(s.className)} {s.section}<p>{s.text||'No written answer.'}</p>{(s.attachmentPath||s.attachmentUrl)&&<p><button type="button" style={soft} onClick={()=>openAttachment(s.attachmentPath,s.attachmentUrl)}>📎 {s.attachmentName||'Open submission'}</button></p>}<p>Status: <b>{s.status}</b></p>{(isAdmin||isTeacher)&&<div style={{display:'flex',gap:8,flexWrap:'wrap'}}><button style={soft} onClick={()=>markSubmission(s,'Checked')}>Mark Checked</button><button style={soft} onClick={()=>markSubmission(s,'Needs Correction')}>Needs Correction</button></div>}</div>):<p className="pending">No submissions yet.</p>}<button style={soft} onClick={()=>setTab('Assignments')}>Back to Assignments</button></div>}
  {selected&&<div style={{...card,border:'2px solid #2457d6'}}><h3>Submit Homework – {selected.title}</h3><p>{selected.studentId&&myChildren.find(s=>s.id===selected.studentId)?.name}</p><form onSubmit={submitHomework} style={{display:'grid',gap:10}}><label>Answer / Notes<textarea rows="4" style={field} value={submissionText} onChange={e=>setSubmissionText(e.target.value)} placeholder="Write your answer or note…"/></label><label>Upload Homework Photo / PDF<input type="file" accept="image/*,.pdf" style={field} onChange={e=>setSubmissionFile(e.target.files?.[0]||null)}/></label><button style={btn} disabled={busy}>{busy?'Submitting…':'Submit Homework'}</button><button type="button" style={soft} onClick={()=>setSelected(null)}>Cancel</button></form></div>}
  <p style={{fontSize:12,color:'#64748b',marginTop:16}}>WhatsApp opens a prepared message. Review the class/parent recipient and send it. The app stores homework and submissions separately for each school.</p>
 </section>;
    }
