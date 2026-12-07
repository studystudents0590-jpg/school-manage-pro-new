import React, {useEffect, useMemo, useState} from 'react';
import {initializeApp, deleteApp} from 'firebase/app';
import {getAuth, createUserWithEmailAndPassword, deleteUser, signOut} from 'firebase/auth';
import {addDoc, collection, deleteDoc, doc, getDocs, onSnapshot, query, serverTimestamp, setDoc, deleteField, updateDoc, where, writeBatch} from 'firebase/firestore';
import {auth, db, firebaseAppInstance} from './firebase';
import {CLASS_OPTIONS, getClassLabel, getClassOptionsWithLegacy} from './classSystem';


const modules=['Dashboard','Students','Admission','Attendance','Examinations','Question Paper Maker','Results & Report Cards','Homework','Timetable','Subjects & Syllabus','Student Performance & Progress','Fee Collection','Teachers & Staff'];
const blank={name:'',email:'',phone:'',loginPassword:'',employeeId:'',designation:'Teacher',qualification:'',joiningDate:'',classes:[],subjects:'',status:'Active'};
const normalizeClasses=value=>Array.isArray(value)?value.map(x=>String(x).trim()).filter(Boolean):String(value||'').split(',').map(x=>x.trim()).filter(Boolean);
const normalizeTeacherPhone=value=>{let digits=String(value||'').replace(/\D/g,'');if(digits.length===10)digits='91'+digits;return digits;};
const teacherAuthEmail=value=>`teacher${normalizeTeacherPhone(value)}@teachers.schoolmanagerpro.app`;
const field={width:'100%',padding:10,border:'1px solid #cbd5e1',borderRadius:8,boxSizing:'border-box',background:'#fff'};
const btn={padding:'9px 12px',border:0,borderRadius:8,cursor:'pointer',fontWeight:650,background:'#2457d6',color:'#fff'};
const soft={...btn,background:'#eef2ff',color:'#1e40af'};
const danger={...btn,background:'#fee2e2',color:'#b91c1c'};

async function syncTeacherSyllabusLinks({db,schoolId,teacherId,teacherName,classes,subjects}){
 const classSet=new Set(normalizeClasses(classes));
 const subjectSet=new Set((subjects||[]).map(x=>String(x).trim().toLocaleLowerCase()).filter(Boolean));
 if(!schoolId||!teacherId||!classSet.size||!subjectSet.size)return {subjects:0,plans:0};
 const subjectSnap=await getDocs(query(collection(db,'schoolSubjects'),where('schoolId','==',schoolId)));
 const matching=subjectSnap.docs.filter(d=>{const s=d.data();return classSet.has(String(s.className||'').trim())&&subjectSet.has(String(s.subjectName||'').trim().toLocaleLowerCase())&&(s.status||'Active')!=='Disabled';});
 if(!matching.length)return {subjects:0,plans:0};
 const planSnap=await getDocs(query(collection(db,'syllabusPlans'),where('schoolId','==',schoolId)));
 const teacherSnap=await getDocs(query(collection(db,'teachers'),where('schoolId','==',schoolId)));
 const teacherAuthUids=teacherSnap.docs.filter(d=>d.id===teacherId).map(d=>d.data().teacherAuthUid).filter(Boolean);
 const ops=[];
 for(const sd of matching){
  const s=sd.data();
  const teacherIds=[...new Set([...(Array.isArray(s.teacherIds)?s.teacherIds:[]),teacherId])];
  const teacherNames=[...new Set([...(Array.isArray(s.teacherNames)?s.teacherNames:[]),teacherName])];
  const teacherAuthUidsForSubject=[...new Set([...(Array.isArray(s.teacherAuthUids)?s.teacherAuthUids:[]),...teacherAuthUids])];
  ops.push({ref:sd.ref,data:{teacherIds,teacherNames,teacherAuthUids:teacherAuthUidsForSubject}});
  planSnap.docs.forEach(pd=>{
   const p=pd.data();
   const samePlan=p.subjectId===sd.id||(p.className===s.className&&p.sessionId===s.sessionId&&String(p.subjectName||'').trim().toLocaleLowerCase()===String(s.subjectName||'').trim().toLocaleLowerCase());
   if(samePlan)ops.push({ref:pd.ref,data:{subjectId:sd.id,className:s.className,subjectName:s.subjectName,teacherIds,teacherNames,teacherAuthUids:teacherAuthUidsForSubject}});
  });
 }
 for(let i=0;i<ops.length;i+=450){const batch=writeBatch(db);ops.slice(i,i+450).forEach(op=>batch.update(op.ref,{...op.data,updatedAt:serverTimestamp()}));await batch.commit();}
 return {subjects:matching.length,plans:ops.length-matching.length};
}
export default function TeachersModule({schoolId,schoolName,profile,onBack}){
 const [rows,setRows]=useState([]),[former,setFormer]=useState([]),[loading,setLoading]=useState(true),[error,setError]=useState(''),[notice,setNotice]=useState('');
 const [form,setForm]=useState(blank),[editing,setEditing]=useState(null),[showForm,setShowForm]=useState(false),[busy,setBusy]=useState(false),[search,setSearch]=useState(''),[formError,setFormError]=useState('');
 const [selected,setSelected]=useState(null),[exitMode,setExitMode]=useState(''),[replacementId,setReplacementId]=useState(''),[reason,setReason]=useState('');
 const [permissionDraft,setPermissionDraft]=useState({}),[permissionError,setPermissionError]=useState(''),[savingPermissions,setSavingPermissions]=useState(false),[showPermissionOverview,setShowPermissionOverview]=useState(false);
 const isAdmin=profile?.role==='schooladmin'||profile?.role==='superadmin';
 useEffect(()=>{if(!schoolId){setRows([]);setFormer([]);setLoading(false);return;}setLoading(true);const q=query(collection(db,'teachers'),where('schoolId','==',schoolId));return onSnapshot(q,s=>{const all=s.docs.map(d=>({id:d.id,...d.data()}));setRows(all.filter(x=>x.status!=='Removed'));setFormer(all.filter(x=>x.status==='Removed'));setLoading(false);},e=>{setError('Teacher records load nahi hue: '+e.message);setLoading(false);});},[schoolId]);
 const active=useMemo(()=>rows.filter(t=>t.status!=='On Hold'&&t.status!=='Removed'),[rows]);
 const filtered=rows.filter(t=>`${t.name} ${t.employeeId} ${t.phone} ${t.email}`.toLowerCase().includes(search.toLowerCase()));
 const openAdd=()=>{setFormError('');setEditing(null);setForm({...blank,employeeId:`${(schoolName||'SCH').replace(/[^A-Za-z]/g,'').slice(0,3).toUpperCase()}-T${String(rows.length+former.length+1).padStart(3,'0')}`});setShowForm(true);};
 const save=async e=>{e.preventDefault();if(busy)return;if(!schoolId){setFormError('Pehle ek school select karein.');return;}setBusy(true);setError('');setFormError('');try{const loginPassword=(form.loginPassword||'').trim();
if(loginPassword&&(!/^([6-9]\d{9}|91[6-9]\d{9})$/.test(String(form.phone||'').replace(/\D/g,''))))throw new Error('Teacher Login ke liye valid 10-digit mobile number zaroori hai.');
const data={
  name:(form.name||'').trim(),
  employeeId:(form.employeeId||'').trim(),
  email:(form.email||'').trim().toLowerCase(),
  phone:(form.phone||'').trim(),
  designation:(form.designation||'Teacher').trim(),
  qualification:(form.qualification||'').trim(),
  joiningDate:form.joiningDate||'',
  schoolId,
  schoolName:schoolName||'',
  classes:normalizeClasses(form.classes),
  subjects:(Array.isArray(form.subjects)?form.subjects:String(form.subjects||'').split(',')).map(x=>String(x).trim()).filter(Boolean),
  updatedAt:serverTimestamp()
};
let savedTeacherId=editing;
if(editing){
  // Send only fields that School Admin is allowed to edit.
  // Never send document id, teacherAuthUid, loginLinkedAt, createdAt or createdBy.
  const {schoolName:keepSchoolName,...editableData}=data;
  const currentTeacher=rows.find(t=>t.id===editing);
  if(currentTeacher?.teacherAuthUid && editableData.email!==currentTeacher.email){
    throw new Error('Is teacher ka contact email linked record mein lock hai. Login mobile number alag se update kiya ja sakta hai.');
  }
  if(currentTeacher?.teacherAuthUid && loginPassword){
    throw new Error('Is Teacher ka Login pehle se bana hua hai. Parent ki tarah free plan par Admin existing password reset nahi kar sakta. Password field blank chhodein; Teacher apne existing password se Login kare.');
  }
  if(currentTeacher?.teacherAuthUid && String(editableData.phone||'').replace(/\D/g,'')!==String(currentTeacher.phone||'').replace(/\D/g,'')){
    throw new Error('Linked Teacher ka mobile number change karne se pehle uska Login safely migrate karna hoga. Abhi purana number hi rakhein.');
  }
  delete editableData.schoolId;
  await updateDoc(doc(db,'teachers',editing),editableData);
}else{
  const created=await addDoc(collection(db,'teachers'),{...data,status:'Active',createdAt:serverTimestamp(),createdBy:auth.currentUser?.uid||''});
  savedTeacherId=created.id;
  // Keep the created record as the current edit target if login provisioning fails.
  // This prevents a retry from creating duplicate Teacher records.
  setEditing(created.id);
}
let loginMessage='';
if(loginPassword){
 const currentTeacher=rows.find(t=>t.id===savedTeacherId);
 if(currentTeacher?.teacherAuthUid)throw new Error('Is Teacher ka Login pehle se linked hai. Parent method mein Admin existing password reset nahi kar sakta. Password blank chhodein.');
 const phone=normalizeTeacherPhone(data.phone);
 if(!/^(91)?[6-9]\d{9}$/.test(phone))throw new Error('Teacher Login ke liye valid 10-digit mobile number zaroori hai.');
 const loginEmail=teacherAuthEmail(phone);
 const secondaryApp=initializeApp(firebaseAppInstance.options,`teacher-create-${Date.now()}`);
 const secondaryAuth=getAuth(secondaryApp);
 let teacherCredential=null;
 let teacherLinkWritten=false;
 try{
  teacherCredential=await createUserWithEmailAndPassword(secondaryAuth,loginEmail,loginPassword);
  const teacherUid=teacherCredential.user.uid;
  // Firestore uses the primary School Admin session (db), while only Auth account
  // creation uses the secondary app. This mirrors the existing Parent workflow.
  await updateDoc(doc(db,'teachers',savedTeacherId),{
   teacherAuthUid:teacherUid,teacherLoginEmail:loginEmail,teacherLoginPhone:phone,
   loginLinkedAt:serverTimestamp(),teacherLoginStatus:'Active',updatedAt:serverTimestamp()
  });
  teacherLinkWritten=true;
  await setDoc(doc(db,'users',teacherUid),{
   role:'teacher',teacherId:savedTeacherId,schoolId,schoolName:schoolName||'',
   displayName:data.name||'Teacher',email:loginEmail,phone,contactEmail:data.email||'',
   createdAt:serverTimestamp(),updatedAt:serverTimestamp()
  });
  loginMessage=` Teacher mobile login ready: ${phone}.`;
 }catch(teacherCreateError){
  if(teacherLinkWritten && teacherCredential?.user){
   try{await updateDoc(doc(db,'teachers',savedTeacherId),{teacherAuthUid:deleteField(),teacherLoginEmail:deleteField(),teacherLoginPhone:deleteField(),loginLinkedAt:deleteField(),teacherLoginStatus:deleteField(),updatedAt:serverTimestamp()});}
   catch(rollbackError){console.error('Teacher link rollback failed; preserve account for manual recovery',rollbackError);}
  }
  if(teacherCredential?.user){try{await deleteUser(teacherCredential.user);}catch(cleanupError){console.error('Teacher Auth cleanup failed',cleanupError);}}
  if(teacherCreateError?.code==='auth/email-already-in-use')throw new Error('Is mobile number ka Teacher Login pehle se registered hai. Existing account ko dobara create nahi kiya gaya. App Owner se account linking check karwayein.');
  if(teacherCreateError?.code==='permission-denied')throw new Error('Firestore Rules ne Teacher Login profile/link ko allow nahi kiya. Updated firestore.rules publish karna zaroori hai.');
  throw teacherCreateError;
 }finally{
  try{await signOut(secondaryAuth);}catch(_){}
  try{await deleteApp(secondaryApp);}catch(_){}
 }
}
let sync={subjects:0,plans:0};
try{sync=await syncTeacherSyllabusLinks({db,schoolId,teacherId:savedTeacherId,teacherName:data.name,classes:data.classes,subjects:data.subjects});}
catch(syncError){if(!loginPassword)throw syncError;console.error('Teacher login was created, but syllabus link sync failed:',syncError);loginMessage+=' Login is ready, but automatic syllabus linking needs attention; existing syllabus data was not deleted.';}
setForm(p=>({...p,loginPassword:''}));setFormError('');setShowForm(false);
setNotice(`Teacher record saved. Automatic syllabus linking: ${sync.subjects} subject(s), ${sync.plans} existing syllabus plan(s). Chapters and topics were preserved.${loginMessage}`);}catch(e){const message=e?.message||'Save failed';setFormError(message);setError(message);}finally{setBusy(false);}};
 const savePermissions=async(t)=>{setSavingPermissions(true);setPermissionError('');try{await updateDoc(doc(db,'teachers',t.id),{permissions:permissionDraft[t.id]||t.permissions||{},permissionsUpdatedAt:serverTimestamp(),permissionsUpdatedBy:auth.currentUser?.uid||''});setNotice('Permissions updated.');setSelected(null);setExitMode('');}catch(e){setPermissionError(e.code==='permission-denied'?'Firestore Rules ne is update ko allow nahi kiya. Teacher record read ho raha hai, lekin permissions update ke liye rules mein permission chahiye.':(e.message||'Permissions save nahi hui.'));}finally{setSavingPermissions(false);}};
 const togglePermission=(id,key)=>setPermissionDraft(p=>({...p,[id]:{...(p[id]||rows.find(t=>t.id===id)?.permissions||{}),[key]:!(p[id]||rows.find(t=>t.id===id)?.permissions||{})[key]}}));
 const setPermissionValue=(id,key,value)=>setPermissionDraft(p=>({...p,[id]:{...(p[id]||rows.find(t=>t.id===id)?.permissions||{}),[key]:value}}));
 const toggleClassAccess=(id,className)=>{const current=p=>p[id]||rows.find(t=>t.id===id)?.permissions||{};setPermissionDraft(p=>{const base=current(p);const assigned=normalizeClasses(rows.find(t=>t.id===id)?.classes);const selected=Array.isArray(base.classAccess)?base.classAccess:assigned;const next=selected.includes(className)?selected.filter(x=>x!==className):[...selected,className];return {...p,[id]:{...base,classAccess:next}};});};
 const permissionActions=['View','Add','Edit','Delete','Print','Export','Copy','Approve','Reject'];
 const permissionModules=modules.filter(m=>!['Dashboard'].includes(m));
 const actionKey=(moduleName,action)=>`${moduleName}: ${action}`;
 const permissionEnabled=(draft,moduleName,action)=>{const key=actionKey(moduleName,action);if(Object.prototype.hasOwnProperty.call(draft,key))return draft[key]===true;if(action==='View')return draft[moduleName]===true; if(moduleName==='Admission'&&(action==='Add'||action==='Edit'))return draft.Admission===true;return false;};
 const changeStatus=async(t,status)=>{try{await updateDoc(doc(db,'teachers',t.id),{status,updatedAt:serverTimestamp()});setNotice(`Teacher status: ${status}`);}catch(e){setError(e.message);}};
 const startExit=(t,mode)=>{setSelected(t);setExitMode(mode);setReason('');setReplacementId('');};
 const confirmExit=async e=>{e.preventDefault();if(!selected)return;setBusy(true);setError('');try{if(exitMode==='replace'){if(!replacementId)throw new Error('Naya teacher select karein.');const next=rows.find(t=>t.id===replacementId);if(!next)throw new Error('Replacement teacher nahi mila.');await updateDoc(doc(db,'teachers',next.id),{classes:[...new Set([...(next.classes||[]),...(selected.classes||[])])],subjects:[...new Set([...(next.subjects||[]),...(selected.subjects||[])])],replacesTeacherId:selected.id,updatedAt:serverTimestamp()});}
 await addDoc(collection(db,'teacherExitRecords'),{schoolId,schoolName:schoolName||'',teacherId:selected.id,teacherName:selected.name,employeeId:selected.employeeId||'',exitType:exitMode==='replace'?'Replaced':'Removed',reason:reason||'Not specified',replacedBy:exitMode==='replace'?replacementId:'',classes:selected.classes||[],subjects:selected.subjects||[],createdAt:serverTimestamp(),createdBy:auth.currentUser?.uid||''});await updateDoc(doc(db,'teachers',selected.id),{status:'Removed',exitReason:reason||'Not specified',exitType:exitMode==='replace'?'Replaced':'Removed',exitDate:new Date().toISOString().slice(0,10),...(exitMode==='replace'?{replacedBy:replacementId}:{}),updatedAt:serverTimestamp()});setNotice(exitMode==='replace'?'Teacher replaced. Historical record preserved.':'Teacher removed from active staff. Historical record preserved.');setSelected(null);setExitMode('');}catch(e){setError(e.message||'Action failed');}finally{setBusy(false);}};
 const resetPassword=async t=>{setFormError('');setEditing(t.id);setForm({...blank,...t,classes:normalizeClasses(t.classes),subjects:(t.subjects||[]).join(', '),loginPassword:''});setShowForm(true);setNotice('Teacher ka mobile login banane ke liye password enter karein. Existing linked Teacher ka password yahan reset nahi hota.');};
 if(!schoolId)return <section className="workspace"><button className="back" onClick={onBack}>← Back</button><h2>Teachers & Staff</h2><div className="pending">Super Admin: upar se ek school select karke Teachers & Staff kholiye.</div></section>;
 return <section className="workspace"><div className="section-head"><div><h2>Teachers & Staff</h2><p>{schoolName||'Selected school'} · Staff records and access controls</p></div><button style={btn} onClick={openAdd}>＋ Add Teacher / Staff</button></div>
 {error&&<p style={{background:'#fee2e2',color:'#991b1b',padding:10,borderRadius:8}}>{error}</p>}{notice&&<p style={{background:'#dcfce7',color:'#166534',padding:10,borderRadius:8}}>{notice}</p>}
 <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(130px,1fr))',gap:10,margin:'14px 0'}}>{[['Active',active.length],['On Hold',rows.filter(t=>t.status==='On Hold').length],['Former',former.length]].map(([k,v])=><div key={k} style={{padding:14,border:'1px solid #e2e8f0',borderRadius:10}}><small>{k} Teachers</small><h2 style={{margin:'5px 0'}}>{v}</h2></div>)}</div>
 <div style={{display:'flex',gap:8,flexWrap:'wrap',marginBottom:12}}><input style={{...field,flex:'1 1 220px'}} placeholder="Search name, employee ID, phone or email" value={search} onChange={e=>setSearch(e.target.value)}/><button type="button" style={soft} onClick={()=>setShowPermissionOverview(true)}>View All Permissions</button></div>
 {loading?<p>Loading teachers...</p>:filtered.length===0?<div className="pending">Abhi teacher record nahi hai. Add Teacher / Staff se shuru karein.</div>:filtered.map(t=><div key={t.id} style={{border:'1px solid #e2e8f0',borderRadius:12,padding:14,marginBottom:12}}><div style={{display:'flex',justifyContent:'space-between',gap:10,flexWrap:'wrap'}}><div><b>{t.name}</b> <span style={{fontSize:12,color:'#64748b'}}>· {t.employeeId}</span><div style={{fontSize:13,color:'#64748b'}}>{t.designation} · {t.email||'No email'} · {t.phone||'No phone'}</div><div style={{fontSize:12,marginTop:4}}>Classes: {normalizeClasses(t.classes).map(getClassLabel).join(', ')||'—'} | Subjects: {(t.subjects||[]).join(', ')||'—'}</div><b style={{fontSize:12,color:t.status==='Active'?'#15803d':t.status==='On Hold'?'#b45309':'#64748b'}}>{t.status}</b> <span style={{fontSize:11,color:t.teacherAuthUid?'#15803d':'#64748b'}}>{t.teacherLoginEmail?'· Mobile Login Active':t.teacherAuthUid?'· Legacy Email Login (migrates on next sign-in)':'· Login not created'}</span></div><div style={{display:'flex',gap:6,flexWrap:'wrap',alignItems:'center'}}><button style={soft} onClick={()=>{setEditing(t.id);setForm({...blank,...t,classes:normalizeClasses(t.classes),subjects:(t.subjects||[]).join(', ')});setShowForm(true);}}>Edit</button><button style={soft} onClick={()=>resetPassword(t)}>{t.teacherAuthUid?'Set / Reset Login':'Create Login'}</button>{t.status==='On Hold'?<button style={btn} onClick={()=>changeStatus(t,'Active')}>Unblock</button>:<button style={soft} onClick={()=>changeStatus(t,'On Hold')}>Block</button>}<button style={soft} onClick={()=>{setPermissionDraft(p=>({...p,[t.id]:t.permissions||{}}));setSelected(t);setExitMode('permissions');}}>Permissions</button><button style={danger} onClick={()=>startExit(t,'remove')}>Remove</button><button style={btn} onClick={()=>startExit(t,'replace')}>Replace</button></div></div></div>)}
 <h3 style={{marginTop:24}}>Former Teachers</h3>{former.length===0?<p style={{color:'#64748b'}}>No former teacher records.</p>:former.map(t=><div key={t.id} style={{padding:12,border:'1px solid #e2e8f0',borderRadius:8,marginBottom:8}}><b>{t.name}</b> · {t.employeeId}<div style={{fontSize:12,color:'#64748b'}}>Exit: {t.exitDate||'—'} · {t.exitReason||'—'} · {t.exitType||'Removed'}</div><button style={soft} onClick={()=>changeStatus(t,'Active')}>Re-activate record</button></div>)}
 {showPermissionOverview&&<div className="overlay"><div className="modal" style={{maxWidth:700,maxHeight:'90vh',overflowY:'auto'}}><h2>Teacher Permission Overview</h2><p style={{fontSize:13,color:'#64748b'}}>School-wise permission summary. A checked module is enabled on that teacher record. Use Manage to change permissions.</p>{rows.length===0?<p>No teacher records.</p>:rows.map(t=>{const granted=modules.filter(m=>(t.permissions||{})[m]);return <div key={t.id} style={{border:'1px solid #e2e8f0',borderRadius:10,padding:12,marginBottom:10}}><div style={{display:'flex',justifyContent:'space-between',gap:8,alignItems:'center',flexWrap:'wrap'}}><div><b>{t.name}</b><div style={{fontSize:12,color:'#64748b'}}>{t.employeeId||'No employee ID'} · {t.status}</div></div><button type="button" style={soft} onClick={()=>{setPermissionDraft(p=>({...p,[t.id]:t.permissions||{}}));setSelected(t);setExitMode('permissions');setShowPermissionOverview(false);}}>Manage</button></div><div style={{marginTop:8,fontSize:13}}>{granted.length?granted.join(' · '):'No modules enabled'}</div></div>})}<div style={{display:'flex',justifyContent:'flex-end',marginTop:12}}><button type="button" style={soft} onClick={()=>setShowPermissionOverview(false)}>Close</button></div></div></div>}
 {showForm&&<div className="overlay"><form className="modal" onSubmit={save} style={{maxWidth:650,maxHeight:'90vh',overflowY:'auto'}}><h2>{editing?'Edit Teacher / Staff':'Add Teacher / Staff'}</h2>{formError&&<p role="alert" style={{background:'#fee2e2',color:'#991b1b',padding:10,borderRadius:8,margin:'8px 0 12px',fontSize:13}}>{formError}</p>}{[['name','Full Name'],['employeeId','Employee ID'],['email','Contact Email (Optional)'],['phone','Mobile Number'],['designation','Designation'],['qualification','Qualification'],['joiningDate','Joining Date']].map(([k,l])=><label key={k} style={{display:'block',marginBottom:10,fontWeight:600,fontSize:13}}>{l}<input required={['name','employeeId','phone'].includes(k)} type={k==='email'?'email':k==='joiningDate'?'date':'text'} inputMode={k==='phone'?'numeric':undefined} style={field} value={form[k]||''} onChange={e=>setForm(p=>({...p,[k]:e.target.value}))}/></label>)}<div style={{marginBottom:12,padding:12,border:'1px solid #cbd5e1',borderRadius:10}}><b style={{fontSize:13}}>Assigned Classes</b><p style={{fontSize:12,color:'#64748b',margin:'4px 0 10px'}}>Teacher ki classes select karein. Student na hone par bhi sabhi standard classes available hain.</p><div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(100px,1fr))',gap:8}}>{getClassOptionsWithLegacy([...CLASS_OPTIONS.map(x=>x.value),...normalizeClasses(form.classes)]).map(option=><label key={option.value} style={{display:'flex',alignItems:'center',gap:6,fontSize:13,fontWeight:500}}><input type="checkbox" checked={normalizeClasses(form.classes).includes(option.value)} onChange={e=>setForm(p=>({...p,classes:e.target.checked?[...normalizeClasses(p.classes),option.value]:normalizeClasses(p.classes).filter(x=>x!==option.value)}))}/>{option.label}</label>)}</div></div><label style={{display:'block',marginBottom:10,fontWeight:600,fontSize:13}}>Assigned Subjects (comma separated)<input type="text" style={field} value={form.subjects||''} onChange={e=>setForm(p=>({...p,subjects:e.target.value}))}/></label><label style={{display:'block',marginBottom:10,fontWeight:600,fontSize:13}}>Create Teacher Login Password<input type="password" minLength={6} required={!editing} autoComplete="new-password" style={field} value={form.loginPassword||''} onChange={e=>setForm(p=>({...p,loginPassword:e.target.value}))} placeholder="At least 6 characters"/></label><p style={{fontSize:12,color:'#64748b'}}>Teacher Parent ki tarah mobile number + password se Login karega. Naye Teacher ke liye password zaroori hai. Password Firebase Authentication mein secure rahega; Firestore mein save nahi hoga. Existing linked Teacher edit karte waqt password blank chhodein; free plan par School Admin existing password reset nahi kar sakta.</p><div style={{display:'flex',gap:8,justifyContent:'flex-end'}}><button type="button" style={soft} onClick={()=>{setFormError('');setShowForm(false);}}>Cancel</button><button type="submit" style={btn} disabled={busy}>{busy?'Saving...':'Save Teacher'}</button></div></form></div>}
 {selected&&exitMode==='permissions'&&<div className="overlay"><div className="modal" style={{maxWidth:900,maxHeight:'92vh',overflowY:'auto'}}><h2>Advanced Permissions – {selected.name}</h2><p style={{fontSize:13,color:'#64748b'}}>Har module ke liye View, Add, Edit, Delete aur extra actions alag set karein. Class Access sirf teacher ki assigned classes ke andar rahega. Existing simple permissions ko preserve kiya gaya hai.</p>{permissionError&&<p style={{background:'#fee2e2',color:'#991b1b',padding:10,borderRadius:8,fontSize:13}}>{permissionError}</p>}
 <div style={{border:'1px solid #cbd5e1',borderRadius:10,padding:12,marginBottom:14}}><b>Class Access</b><p style={{fontSize:12,color:'#64748b',margin:'5px 0 10px'}}>Teacher ko assigned classes me se ek, do ya sabhi select karein. Koi class select na ho to teacher ko student records ka class access nahi milega.</p><div style={{display:'flex',gap:8,flexWrap:'wrap',marginBottom:10}}><button type="button" style={soft} onClick={()=>setPermissionValue(selected.id,'classAccess',normalizeClasses(selected.classes))}>All Assigned Classes</button><button type="button" style={soft} onClick={()=>setPermissionValue(selected.id,'classAccess',[])}>Clear All</button></div><div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(120px,1fr))',gap:8}}>{normalizeClasses(selected.classes).map(c=><label key={c} style={{display:'flex',alignItems:'center',gap:7,padding:8,border:'1px solid #e2e8f0',borderRadius:8}}><input type="checkbox" checked={(Array.isArray((permissionDraft[selected.id]||selected.permissions||{}).classAccess)?(permissionDraft[selected.id]||selected.permissions||{}).classAccess:normalizeClasses(selected.classes)).includes(c)} onChange={()=>toggleClassAccess(selected.id,c)}/>{getClassLabel(c)}</label>)}</div></div>
 <div style={{overflowX:'auto',border:'1px solid #cbd5e1',borderRadius:10}}><table style={{width:'100%',minWidth:760,borderCollapse:'collapse'}}><thead><tr><th style={{textAlign:'left',padding:9,position:'sticky',left:0,background:'#f8fafc'}}>Module</th>{permissionActions.map(a=><th key={a} style={{padding:8,background:'#f8fafc'}}>{a}</th>)}</tr></thead><tbody>{permissionModules.map(m=>{const draft=permissionDraft[selected.id]||selected.permissions||{};return <tr key={m}><td style={{padding:9,borderTop:'1px solid #e2e8f0',fontWeight:600,position:'sticky',left:0,background:'#fff'}}>{m}</td>{permissionActions.map(a=><td key={a} style={{textAlign:'center',padding:8,borderTop:'1px solid #e2e8f0'}}><input aria-label={`${m} ${a}`} type="checkbox" checked={permissionEnabled(draft,m,a)} disabled={a!=='View'&&!draft[m]&&!permissionEnabled(draft,m,'View')} onChange={()=>setPermissionValue(selected.id,actionKey(m,a),!permissionEnabled(draft,m,a))}/></td>)}</tr>})}</tbody></table></div>
 <p style={{fontSize:12,color:'#64748b',marginTop:8}}>Legacy compatibility: Admission ka existing ON switch Add/Edit ko allow karega jab tak granular setting alag se save na ki gayi ho. Delete, Approve aur Reject default se OFF rahenge.</p>
 <div style={{display:'flex',gap:8,justifyContent:'flex-end',marginTop:14}}><button type="button" style={soft} onClick={()=>{setSelected(null);setExitMode('');}}>Cancel</button><button type="button" style={btn} disabled={savingPermissions} onClick={()=>savePermissions(selected)}>{savingPermissions?'Saving...':'Save Permissions'}</button></div></div></div>}
 {selected&&exitMode!=='permissions'&&<div className="overlay"><form className="modal" onSubmit={confirmExit}><h2>{exitMode==='replace'?'Replace Teacher':'Remove Teacher'}</h2><p>Teacher: <b>{selected.name}</b></p>{exitMode==='replace'&&<label style={{display:'block',marginBottom:12}}>Next Teacher<select required style={field} value={replacementId} onChange={e=>setReplacementId(e.target.value)}><option value="">Select replacement teacher</option>{active.filter(t=>t.id!==selected.id).map(t=><option key={t.id} value={t.id}>{t.name} ({t.employeeId})</option>)}</select></label>}<label style={{display:'block',marginBottom:12}}>Reason<input style={field} value={reason} onChange={e=>setReason(e.target.value)} placeholder="Resigned / transferred / other"/></label><p style={{fontSize:12,color:'#64748b'}}>Teacher record will be marked Former. Historical record will remain. This does not delete Firebase Authentication account or revoke existing login sessions; secure backend is required for that.</p><div style={{display:'flex',gap:8,justifyContent:'flex-end'}}><button type="button" style={soft} onClick={()=>setSelected(null)}>Cancel</button><button style={danger} disabled={busy}>{busy?'Saving...':'Confirm'}</button></div></form></div>}
 </section>;
}
